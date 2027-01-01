"""Train the furniture detector: a separate model from the electrical symbol detector.

Without ``--train`` this only checks the tiles (every file hash), the starting weights and
the plan, and prints them. With ``--train`` it writes a new run folder under
``storage/training/`` (Git-ignored). It never touches the app, the ``power80`` profile, its
legend or its training sets.

The model is ``yolo11n-pose``: normal boxes and classes plus two points per piece, the
middle of its back and the middle of its front. They tell which way a bed, a sofa or a
toilet faces, which a plain box cannot. Everything the starting weights share with it
(backbone, neck and box layers) is copied from ``power80``, which already knows VED's
paper and line work; the class and point layers start new. Nothing is downloaded.

This PC has gone off by itself under load, so training is gentle:
- The card rests between two batches, so it works only for the share ``--duty`` of the time.
  The time that it waits for the next tiles counts as rest. When it comes within 5 degrees of
  ``--max-celsius``, it rests longer, because a block that ends by heat loses its last epoch.
- A run is cut in blocks. No new epoch starts when it would not end within ``--minutes``;
  the same command with ``--resume`` goes on. Let the PC rest some minutes in between.
- ``sensors.csv`` in the run folder gets a line every 5 seconds: temperature, power, card
  load, processor load and speed, and free memory. Each line is on the disk at once, so the
  last values are there after a power cut.
- A block ends at once when the card is hotter than ``--max-celsius``, when its temperature
  can no longer be read, or when the PC holds its processor back for half a minute.
- A checkpoint is written every epoch. If a power cut damaged it, ``--resume`` goes on from
  the copy that was kept before the block.

Mixed precision stays off, because its self-check downloads a model.

Example:
  backend/.venv/Scripts/python.exe scripts/train_furniture_detector.py \
      --dataset storage/training/furniture-tiles-v1 --output storage/training/furniture-run-v1            # check only
  ... --train --epochs 30                                                                                 # first block
  ... --train --resume                                                                                    # next block
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import threading
import time
from datetime import UTC, datetime
from pathlib import Path

os.environ.setdefault("YOLO_AUTOINSTALL", "false")
os.environ.setdefault("YOLO_OFFLINE", "true")
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))       # the power80 checkpoint names classes from the app
sys.path.insert(0, str(Path(__file__).resolve().parent))

from furniture_shapes import CLASSES  # noqa: E402
from pc_load import HELD_BACK_BELOW, ProcessorSpeed  # noqa: E402
from prepare_furniture_dataset import TEST_KIND, TILE, TILES_KIND  # noqa: E402

RUN_KIND = "ved-furniture-training-run-v1"
START_WEIGHTS = ROOT / "storage" / "training" / "power-quality-20261007-tail-contrast-v12" / "weights" / "last.pt"
ARCHITECTURE = "yolo11n-pose.yaml"
AUGMENTATION = {"fliplr": 0.5, "flipud": 0.5, "scale": 0.15, "translate": 0.06, "degrees": 0.0, "hsv_h": 0.03, "hsv_s": 0.4,
                "hsv_v": 0.3, "mosaic": 0.0, "mixup": 0.0, "erasing": 0.0}


class BlockDone(Exception):
    """Ends a block. The text says why: ``time``, ``heat``, ``no temperature`` or ``slow processor``."""


def digest(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def save_record(path: Path, data: dict) -> None:
    """Write a manifest so that a power cut leaves the old one or the new one, never half of it."""
    draft = path.with_suffix(".new")
    with draft.open("w", encoding="utf-8") as stream:
        json.dump(data, stream, indent=1)
        stream.flush()
        os.fsync(stream.fileno())
    draft.replace(path)


def validate_dataset(dataset: Path) -> dict:
    """Refuse tiles that changed, that are not made-up tiles, or that lack a split."""
    manifest = json.loads((dataset / "manifest.json").read_text(encoding="utf-8"))
    if manifest.get("kind") == TEST_KIND:
        raise ValueError("These are frozen test pages. They are never trained on.")
    if manifest.get("kind") != TILES_KIND:
        raise ValueError("Not a furniture tile dataset.")
    if tuple(manifest["classes"]) != CLASSES or manifest["tile"] != TILE:
        raise ValueError("The tiles were made for other classes or another tile size.")
    if digest(dataset / "data.yaml") != manifest["data_yaml_sha256"]:
        raise ValueError("data.yaml changed after the manifest was written.")
    expected = {}
    for row in manifest["files"]:
        if row["split"] not in ("train", "val") or Path(row["name"]).name != row["name"]:
            raise ValueError("Invalid dataset file entry.")
        expected[f"images/{row['split']}/{row['name']}.jpg"] = row["image_sha256"]
        expected[f"labels/{row['split']}/{row['name']}.txt"] = row["label_sha256"]
    present = {path.relative_to(dataset).as_posix() for folder in ("images", "labels")
               for path in (dataset / folder).rglob("*") if path.is_file() and path.suffix != ".cache"}
    if present != set(expected):
        raise ValueError("Dataset files were added or removed after the manifest was written.")
    for relative, sha in expected.items():
        if digest(dataset / relative) != sha:
            raise ValueError(f"Dataset file changed: {relative}")
    if {row["split"] for row in manifest["files"]} != {"train", "val"}:
        raise ValueError("Both training and validation tiles are required.")
    return manifest


def card_state() -> dict | None:
    """Temperature, power, load, clock and memory of the graphics card, or None when they cannot be read."""
    try:
        answer = subprocess.run(["nvidia-smi", "--query-gpu=temperature.gpu,power.draw,utilization.gpu,clocks.sm,memory.used",
                                 "--format=csv,noheader,nounits"], capture_output=True, text=True, timeout=20)
        values = [float(value) for value in answer.stdout.strip().splitlines()[0].split(",")]      # some drivers write 46.20
        return dict(zip(("celsius", "watts", "load", "mhz", "memory_mb"), values, strict=True))
    except (OSError, ValueError, IndexError, subprocess.TimeoutExpired):
        return None


class Sensors:
    """Writes the state of the PC to a file every few seconds, each line at once on the disk."""

    FIELDS = ("time", "doing", "card_celsius", "card_watts", "card_load", "card_mhz", "card_memory_mb", "processor_load", "processor_speed",
              "free_memory_mb")

    def __init__(self, path: Path, every=5.0):
        self.path, self.every, self.doing = path, every, "starting"
        self.celsius, self.hottest, self.most_watts, self.unread, self.slow = None, 0.0, 0.0, 0, 0
        self.speed = ProcessorSpeed()
        self._end = threading.Event()
        self._thread = threading.Thread(target=self._run, name="sensors", daemon=True)

    def read(self):
        import psutil

        card = card_state()
        self.unread = 0 if card else self.unread + 1
        card = card or {}
        self.celsius = card.get("celsius")
        self.hottest = max(self.hottest, card.get("celsius", 0.0))
        self.most_watts = max(self.most_watts, card.get("watts", 0.0))
        speed = self.speed.read()
        self.slow = self.slow + 1 if speed is not None and speed < HELD_BACK_BELOW else 0
        return (datetime.now().isoformat(timespec="seconds"), self.doing, *(card.get(name, "") for name in ("celsius", "watts", "load", "mhz", "memory_mb")),
                psutil.cpu_percent(), "" if speed is None else speed, psutil.virtual_memory().available // 2 ** 20)

    def _run(self):
        new = not self.path.is_file()
        with self.path.open("a", encoding="utf-8", newline="") as stream:
            if new:
                stream.write(",".join(self.FIELDS) + "\n")
            while True:
                stream.write(",".join(str(value) for value in self.read()) + "\n")
                stream.flush()
                os.fsync(stream.fileno())
                if self._end.wait(self.every):
                    return

    def check(self, most):
        """Stop the block when the card is too hot, when nobody can tell how hot it is, or when the PC protects itself."""
        if self.celsius is not None and self.celsius > most:
            raise BlockDone("heat")
        if self.unread >= 6:
            raise BlockDone("no temperature")
        if self.slow >= 6:
            raise BlockDone("slow processor")

    def __enter__(self):
        self._thread.start()
        return self

    def __exit__(self, *_details):
        self._end.set()
        self._thread.join(timeout=30)


def share_of_work(duty, celsius, most):
    """The share of the time that the card may work: ``duty`` while it is cool, less within 5 degrees of the limit."""
    if celsius is None or celsius <= most - 5:
        return duty
    return min(duty, max(0.2, duty - (duty - 0.2) * (celsius - (most - 5)) / 5))


def opens(path: Path) -> bool:
    """Whether a checkpoint is whole. A power cut can leave half a file."""
    import torch

    try:
        saved = torch.load(path, map_location="cpu", weights_only=False)
        return isinstance(saved, dict) and saved.get("epoch", -1) >= 0 and saved.get("ema") is not None
    except Exception:                                   # any damage at all means: do not use this file
        return False


def whole_checkpoint(output: Path, is_whole=opens) -> Path:
    """The last checkpoint of a run. A damaged one is put aside and replaced by the copy kept before the block."""
    last, kept = output / "train" / "weights" / "last.pt", output / "before-this-block.pt"
    if last.is_file() and is_whole(last):
        return last
    if not kept.is_file() or not is_whole(kept):
        raise ValueError("No checkpoint of this run opens without errors.")
    if last.is_file():
        last.replace(output / "damaged-last.pt")
    shutil.copy2(kept, last)
    print("The last checkpoint was damaged. Going on from the copy that was kept before the block.")
    return last


def epochs_in(results: Path) -> int:
    """Finished epochs. After a power cut one epoch can be in the table twice."""
    if not results.is_file():
        return 0
    return len({row.split(",")[0].strip() for row in results.read_text(encoding="utf-8").splitlines()[1:] if row.strip()})


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--dataset", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True, help="New run folder; an existing one only with --resume.")
    parser.add_argument("--weights", type=Path, default=START_WEIGHTS, help="Starting weights that are already on this PC.")
    parser.add_argument("--architecture", default=ARCHITECTURE, choices=("yolo11n-pose.yaml", "yolo11s-pose.yaml"))
    parser.add_argument("--epochs", type=int, default=30)
    parser.add_argument("--batch", type=int, default=8)
    parser.add_argument("--lr", type=float, default=0.001)
    parser.add_argument("--minutes", type=float, default=10.0, help="A block lasts at most so many minutes, but at least one epoch.")
    parser.add_argument("--duty", type=float, default=0.5, help="Share of the time that the card works, 0.2 to 1.")
    parser.add_argument("--loaders", type=int, default=0, help="Extra processes that read tiles. Each needs about 2 GB of memory, so 0 on this PC.")
    parser.add_argument("--max-celsius", type=int, default=75)
    parser.add_argument("--device", default="cuda:0")
    parser.add_argument("--resume", action="store_true")
    parser.add_argument("--train", action="store_true", help="Really train.")
    args = parser.parse_args(argv)
    args.output, args.dataset, args.weights = (path if path.is_absolute() else ROOT / path for path in (args.output, args.dataset, args.weights))
    if not 1 <= args.epochs <= 300 or not 1 <= args.batch <= 64 or not 0 < args.lr <= 0.05 or not 0 <= args.loaders <= 4 or not 0.2 <= args.duty <= 1:
        parser.error("epochs, batch, lr, loaders or duty is out of range")
    if (ROOT / "storage" / "training").resolve() not in args.output.resolve().parents:
        parser.error("Write to storage/training/ only: it is private and Git-ignored.")
    if args.output.exists() and not args.resume:
        parser.error("Refusing to replace an existing run folder. Use --resume to go on with it.")
    if args.resume and not (args.output / "train" / "weights" / "last.pt").is_file():
        parser.error("Nothing to resume: this run has no checkpoint.")
    if not args.weights.is_file():
        parser.error("The starting weights are not on this PC. Nothing is downloaded.")
    manifest = validate_dataset(args.dataset)
    if args.resume:
        plan = json.loads((args.output / "run-manifest.json").read_text(encoding="utf-8"))
        if plan["dataset_manifest_sha256"] != digest(args.dataset / "manifest.json"):
            parser.error("This run was started with other tiles.")
        if plan.get("finished"):
            parser.error("This run is already finished.")
    else:
        plan = {"kind": RUN_KIND, "architecture": args.architecture, "classes": list(CLASSES), "points": ["back", "front"],
                "starting_weights": str(args.weights), "starting_weights_sha256": digest(args.weights),
                "dataset": str(args.dataset.resolve()), "dataset_manifest_sha256": digest(args.dataset / "manifest.json"),
                "tiles": manifest["tiles"], "source": manifest["source"], "epochs": args.epochs, "batch": args.batch, "lr0": args.lr,
                "optimizer": "AdamW", "seed": 0, "imgsz": TILE, "device": args.device, "mixed_precision": False,
                "augmentation": AUGMENTATION, "blocks": [],
                "note": "Separate from the electrical symbol detector. Not used by the app."}
    print(json.dumps({key: value for key, value in plan.items() if key != "blocks"}, indent=1))
    if not args.train:
        print("Check only: tiles and weights are fine, nothing trained. Add --train to train.")
        return 0
    if args.device.startswith("cuda") and card_state() is None:
        parser.error("The temperature of the graphics card cannot be read, so training could not stop when it gets hot.")

    import torch
    from ultralytics import YOLO
    from ultralytics.utils import checks

    checks.AUTOINSTALL = False
    on_card = args.device.startswith("cuda")
    started = time.monotonic()
    clock = {"batch": started, "ended": started, "owed": 0.0, "epoch": started, "longest_epoch": 0.0}
    batches = []

    def work_starts(*_trainer):
        """Before every batch: the rest that the card still has to get for the batch before."""
        time.sleep(max(0.0, clock["owed"] - (time.monotonic() - clock["ended"])))
        clock["owed"], clock["batch"] = 0.0, time.monotonic()

    def work_ends(trainer=None):
        """After every batch: let the card finish, and note how long it must rest."""
        if hasattr(trainer, "batch_size"):
            batches[:] = [trainer.batch_size]                          # Ultralytics halves it by itself when memory runs out
        if on_card:
            torch.cuda.synchronize()
            sensors.check(args.max_celsius)
        clock["ended"] = time.monotonic()
        clock["owed"] = (clock["ended"] - clock["batch"]) * (1 / share_of_work(args.duty, sensors.celsius if on_card else None, args.max_celsius) - 1)

    def epoch_starts(_trainer):
        sensors.doing = "training"
        clock["epoch"] = time.monotonic()

    def end_of_epoch(trainer):
        now = time.monotonic()
        clock["longest_epoch"] = max(clock["longest_epoch"], now - clock["epoch"])
        if now - started + clock["longest_epoch"] > args.minutes * 60 and trainer.epoch + 1 < trainer.epochs:
            raise BlockDone("time")

    args.output.mkdir(parents=True, exist_ok=args.resume)
    if args.resume:
        checkpoint = whole_checkpoint(args.output)
        shutil.copy2(checkpoint, args.output / "before-this-block.pt")     # the PC may go off while the next one is written
    record = args.output / "run-manifest.json"
    block = {"started_at": datetime.now(UTC).isoformat(), "duty": args.duty, "ended_by": "cut off"}      # stays when the PC goes off
    plan["blocks"].append(block)
    save_record(record, plan)
    if on_card:
        torch.cuda.reset_peak_memory_stats()
    if args.resume:
        model = YOLO(str(checkpoint))
        settings = {"resume": True, "workers": args.loaders, "batch": args.batch}
    else:
        model = YOLO(str(args.weights))
        if tuple(model.names.values()) != CLASSES:                     # other weights share only backbone, neck and box layers
            model = YOLO(args.architecture).load(str(args.weights))
        settings = {"data": str((args.dataset / "data.yaml").resolve()), "epochs": args.epochs, "imgsz": TILE, "batch": args.batch,
                    "device": args.device, "workers": args.loaders, "cache": False, "seed": 0, "deterministic": True,
                    "project": str(args.output.resolve()), "name": "train", "exist_ok": False, "plots": False, "optimizer": "AdamW",
                    "lr0": args.lr, "lrf": 0.02, "cos_lr": True, "warmup_epochs": 1.0, "close_mosaic": 0, "patience": 0,
                    "amp": False, "max_det": 300, **AUGMENTATION}
    for event, action in (("on_train_epoch_start", epoch_starts), ("on_train_batch_start", work_starts), ("on_train_batch_end", work_ends),
                          ("on_val_batch_start", work_starts), ("on_val_batch_end", work_ends), ("on_model_save", end_of_epoch)):
        model.add_callback(event, action)
    finished, ended_by = True, "end of training"
    with Sensors(args.output / "sensors.csv") as sensors:
        try:
            model.train(**settings)
        except BlockDone as why:
            finished, ended_by = False, str(why)
        sensors.doing = "done"
    block["ended_by"], block["minutes"] = ended_by, round((time.monotonic() - started) / 60, 1)
    block["hottest_celsius"], block["most_watts"] = sensors.hottest, sensors.most_watts
    block["batch_used"] = batches[0] if batches else None
    if on_card:
        block["vram_peak_bytes"] = torch.cuda.max_memory_allocated()
    results = args.output / "train" / "results.csv"
    block["epochs_done"] = epochs_in(results)
    plan["finished"] = finished
    if finished:
        weights = args.output / "train" / "weights"
        plan["weights_sha256"] = {name: digest(weights / name) for name in ("best.pt", "last.pt") if (weights / name).is_file()}
        (args.output / "before-this-block.pt").unlink(missing_ok=True)
    save_record(record, plan)
    print(json.dumps({"finished": finished, **block, **({"weights_sha256": plan["weights_sha256"]} if finished else {})}, indent=1))
    if not finished:
        print("Block finished. Go on with --train --resume.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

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

A run can be cut in blocks so this PC can rest and other jobs get their turn: ``--minutes``
stops after that time at the end of an epoch, and the same command with ``--resume`` goes
on. A checkpoint is written every epoch. Training waits while the graphics card is hotter
than ``--max-celsius``. Mixed precision stays off, because its self-check downloads a model.

Example:
  backend/.venv/Scripts/python.exe scripts/train_furniture_detector.py \
      --dataset storage/training/furniture-tiles-v1 --output storage/training/furniture-run-v1            # check only
  ... --train --epochs 30 --minutes 28                                                                    # first block
  ... --train --resume --minutes 28                                                                       # next block
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

os.environ.setdefault("YOLO_AUTOINSTALL", "false")
os.environ.setdefault("YOLO_OFFLINE", "true")
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))       # the power80 checkpoint names classes from the app
sys.path.insert(0, str(Path(__file__).resolve().parent))

from furniture_shapes import CLASSES  # noqa: E402
from prepare_furniture_dataset import TEST_KIND, TILE, TILES_KIND  # noqa: E402

RUN_KIND = "ved-furniture-training-run-v1"
START_WEIGHTS = ROOT / "storage" / "training" / "power-quality-20261007-tail-contrast-v12" / "weights" / "last.pt"
ARCHITECTURE = "yolo11n-pose.yaml"
AUGMENTATION = {"fliplr": 0.5, "flipud": 0.5, "scale": 0.15, "translate": 0.06, "degrees": 0.0, "hsv_h": 0.03, "hsv_s": 0.4,
                "hsv_v": 0.3, "mosaic": 0.0, "mixup": 0.0, "erasing": 0.0}


class BlockDone(Exception):
    """Raised at the end of an epoch when the time of this block is used up."""


def digest(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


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


def card_celsius() -> int | None:
    try:
        answer = subprocess.run(["nvidia-smi", "--query-gpu=temperature.gpu", "--format=csv,noheader"], capture_output=True, text=True, timeout=20)
        return round(float(answer.stdout.replace(",", " ").split()[0]))      # some drivers write 46.20
    except (OSError, ValueError, IndexError, subprocess.TimeoutExpired):
        return None


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--dataset", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True, help="New run folder; an existing one only with --resume.")
    parser.add_argument("--weights", type=Path, default=START_WEIGHTS, help="Starting weights that are already on this PC.")
    parser.add_argument("--architecture", default=ARCHITECTURE, choices=("yolo11n-pose.yaml", "yolo11s-pose.yaml"))
    parser.add_argument("--epochs", type=int, default=30)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--lr", type=float, default=0.001)
    parser.add_argument("--minutes", type=float, default=28.0, help="Stop this block after so many minutes, at the end of an epoch.")
    parser.add_argument("--loaders", type=int, default=0, help="Extra processes that read tiles. Each needs about 2 GB of memory, so 0 on this PC.")
    parser.add_argument("--max-celsius", type=int, default=79)
    parser.add_argument("--device", default="cuda:0")
    parser.add_argument("--resume", action="store_true")
    parser.add_argument("--train", action="store_true", help="Really train.")
    args = parser.parse_args(argv)
    args.output, args.dataset, args.weights = (path if path.is_absolute() else ROOT / path for path in (args.output, args.dataset, args.weights))
    if not 1 <= args.epochs <= 300 or not 1 <= args.batch <= 64 or not 0 < args.lr <= 0.05 or not 0 <= args.loaders <= 4:
        parser.error("epochs, batch, lr or loaders is out of range")
    if (ROOT / "storage" / "training").resolve() not in args.output.resolve().parents:
        parser.error("Write to storage/training/ only: it is private and Git-ignored.")
    checkpoint = args.output / "train" / "weights" / "last.pt"
    if args.output.exists() and not args.resume:
        parser.error("Refusing to replace an existing run folder. Use --resume to go on with it.")
    if args.resume and not checkpoint.is_file():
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
    if args.device.startswith("cuda") and card_celsius() is None:
        parser.error("The temperature of the graphics card cannot be read, so training could not wait when it gets hot.")

    import torch
    from ultralytics import YOLO
    from ultralytics.utils import checks

    checks.AUTOINSTALL = False
    started, last_look = time.monotonic(), [0.0]
    hottest, batches = [0], []

    def stay_cool(trainer=None):
        batches[:] = [getattr(trainer, "batch_size", None)]            # Ultralytics halves it by itself when memory runs out
        if time.monotonic() - last_look[0] < 15:
            return
        last_look[0] = time.monotonic()
        celsius = card_celsius()
        hottest[0] = max(hottest[0], celsius or 0)
        while celsius is not None and celsius > args.max_celsius:
            print(f"[furniture] graphics card at {celsius} C, waiting", flush=True)
            time.sleep(20)
            celsius = card_celsius()

    def end_of_epoch(trainer):
        if time.monotonic() - started > args.minutes * 60 and trainer.epoch + 1 < trainer.epochs:
            raise BlockDone

    args.output.mkdir(parents=True, exist_ok=args.resume)
    if args.resume:
        shutil.copy2(checkpoint, args.output / "before-this-block.pt")     # the PC may go off while the next one is written
    record = args.output / "run-manifest.json"
    record.write_text(json.dumps(plan, indent=1), encoding="utf-8")
    if args.device.startswith("cuda"):
        torch.cuda.reset_peak_memory_stats()
    block = {"started_at": datetime.now(UTC).isoformat()}
    if args.resume:
        model = YOLO(str(checkpoint))
        settings = {"resume": True, "workers": args.loaders}
    else:
        model = YOLO(args.architecture).load(str(args.weights))
        settings = {"data": str((args.dataset / "data.yaml").resolve()), "epochs": args.epochs, "imgsz": TILE, "batch": args.batch,
                    "device": args.device, "workers": args.loaders, "cache": False, "seed": 0, "deterministic": True,
                    "project": str(args.output.resolve()), "name": "train", "exist_ok": False, "plots": False, "optimizer": "AdamW",
                    "lr0": args.lr, "lrf": 0.02, "cos_lr": True, "warmup_epochs": 1.0, "close_mosaic": 0, "patience": 0,
                    "amp": False, "max_det": 300, **AUGMENTATION}
    model.add_callback("on_train_batch_end", stay_cool)
    model.add_callback("on_model_save", end_of_epoch)
    finished = True
    try:
        model.train(**settings)
    except BlockDone:
        finished = False
    block["minutes"] = round((time.monotonic() - started) / 60, 1)
    block["hottest_celsius"] = hottest[0]
    block["batch_used"] = batches[0] if batches else None
    if args.device.startswith("cuda"):
        block["vram_peak_bytes"] = torch.cuda.max_memory_allocated()
    results = args.output / "train" / "results.csv"
    block["epochs_done"] = max(0, len(results.read_text(encoding="utf-8").strip().splitlines()) - 1) if results.is_file() else 0
    plan["blocks"].append(block)
    plan["finished"] = finished
    if finished:
        weights = args.output / "train" / "weights"
        plan["weights_sha256"] = {name: digest(weights / name) for name in ("best.pt", "last.pt") if (weights / name).is_file()}
        (args.output / "before-this-block.pt").unlink(missing_ok=True)
    record.write_text(json.dumps(plan, indent=1), encoding="utf-8")
    print(json.dumps({"finished": finished, **block, **({"weights_sha256": plan["weights_sha256"]} if finished else {})}, indent=1))
    if not finished:
        print("Block finished. Go on with --train --resume.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

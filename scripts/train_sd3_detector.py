"""SD3: fine-tune the power80 detector on an inference-matched tile dataset.

Never runs by accident: without ``--train`` it only validates the dataset (every
file hash, the hold-out check, the class head and the base checkpoint) and prints
the planned run. Training needs the user's explicit approval (AGENTS.md: no
training without approval) and writes a *new* run folder under
``storage/training/`` (Git-ignored). It never replaces ``power80`` or changes the
app's profile; switching profiles is SD8, after the frozen-test comparison.

Settings follow the plan: the same 80-class head warm-started from ``power80``
(replay of the earlier training data is out of scope here, see the plan), 320 px
input as at inference, flips and +-20% scale jitter at train time, mosaic off
(tiles are already page crops), GPU when available, mixed precision off (its
self-check would download a model; the small head fits in 6 GB without it). VRAM peak and duration are
recorded in ``run-manifest.json``.

Example:
  backend/.venv/Scripts/python.exe scripts/train_sd3_detector.py \
      --dataset storage/training/sd3-dataset-20261220 \
      --output storage/training/sd3-power80-ft-20261220            # dry run
  ... --train --epochs 60                                           # after approval
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

os.environ.setdefault("YOLO_AUTOINSTALL", "false")
os.environ.setdefault("YOLO_OFFLINE", "true")
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from prepare_sd3_dataset import DATASET_KIND, MODEL_INPUT  # noqa: E402


def digest(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def validate_dataset(dataset: Path, *, base_checkpoint_sha256: str) -> dict:
    """Refuse a dataset whose files, hold-out check or base model changed."""
    manifest = json.loads((dataset / "manifest.json").read_text(encoding="utf-8"))
    if manifest.get("kind") != DATASET_KIND:
        raise ValueError("Not an SD3 dataset.")
    if not str(manifest.get("holdout_check", "")).startswith("passed"):
        raise ValueError("The dataset's hold-out check did not pass.")
    if manifest.get("base_checkpoint_sha256") != base_checkpoint_sha256:
        raise ValueError("The dataset was built for another base checkpoint.")
    if manifest["geometry"]["model_input"] != MODEL_INPUT:
        raise ValueError("The dataset geometry differs from inference.")
    expected = {}
    for row in manifest["files"]:
        if row["split"] not in ("train", "val") or Path(row["name"]).name != row["name"]:
            raise ValueError("Invalid dataset file entry.")
        expected[f"images/{row['split']}/{row['name']}.png"] = row["image_sha256"]
        expected[f"labels/{row['split']}/{row['name']}.txt"] = row["label_sha256"]
    present = {path.relative_to(dataset).as_posix() for folder in ("images", "labels")
               for path in (dataset / folder).rglob("*") if path.is_file()}
    if present != set(expected):
        raise ValueError("Dataset files were added or removed after the manifest was written.")
    for relative, sha in expected.items():
        if digest(dataset / relative) != sha:
            raise ValueError(f"Dataset file changed: {relative}")
    splits = {row["split"] for row in manifest["files"]}
    if splits != {"train", "val"}:
        raise ValueError("Both training and validation tiles are required.")
    return manifest


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--dataset", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True, help="New run folder (must not exist).")
    parser.add_argument("--epochs", type=int, default=60)
    parser.add_argument("--batch", type=int, default=8)
    parser.add_argument("--device", default="cuda:0")
    parser.add_argument("--train", action="store_true", help="Actually train (needs the user's approval).")
    args = parser.parse_args()
    if not 1 <= args.epochs <= 300 or args.batch not in (2, 4, 8, 16, 32):
        parser.error("epochs must be 1-300 and batch one of 2, 4, 8, 16, 32")
    if args.output.exists():
        parser.error("Refusing to replace an existing run folder.")

    from app.ai.floor_plan_interpretation import multiclass_symbol_detector as runtime

    classes = runtime.verify_artifacts()
    manifest = validate_dataset(args.dataset, base_checkpoint_sha256=runtime.CHECKPOINT_SHA256)
    if {row["id"]: row["label"] for row in manifest["classes"]} != {key: name for key, (name, _) in classes.items()}:
        raise ValueError("Dataset classes differ from the power80 head.")
    counts = {split: sum(row["split"] == split for row in manifest["files"]) for split in ("train", "val")}
    plan = {"kind": "ved-sd3-training-run-v1", "base_profile": runtime.PROFILE,
            "base_checkpoint": str(runtime.CHECKPOINT), "base_checkpoint_sha256": runtime.CHECKPOINT_SHA256,
            "dataset": str(args.dataset.resolve()), "dataset_manifest_sha256": digest(args.dataset / "manifest.json"),
            "tiles": counts, "epochs": args.epochs, "batch": args.batch, "device": args.device,
            "imgsz": MODEL_INPUT, "augmentation": {"fliplr": 0.5, "flipud": 0.5, "scale": 0.2, "translate": 0.1,
                                                   "hsv_v": 0.15, "mosaic": 0, "degrees": 0},
            "replaces_profile": False,
            "note": "Development candidate only. Accuracy comes from the SD0 frozen test set (SD8 gate)."}
    print(json.dumps(plan, indent=1))
    if not args.train:
        print("Dry run: dataset valid; nothing trained. Add --train once training is approved.")
        return 0

    import torch
    from ultralytics import YOLO

    args.output.mkdir(parents=True)
    plan["started_at"] = datetime.now(UTC).isoformat()
    (args.output / "run-manifest.json").write_text(json.dumps(plan, indent=1), encoding="utf-8")
    if args.device.startswith("cuda"):
        torch.cuda.reset_peak_memory_stats()
    started = time.perf_counter()
    model = YOLO(str(runtime.CHECKPOINT))
    model.train(data=str((args.dataset / "data.yaml").resolve()), epochs=args.epochs, imgsz=MODEL_INPUT,
                batch=args.batch, device=args.device, workers=0, cache=False, seed=0, deterministic=True,
                project=str(args.output.resolve()), name="train", exist_ok=False, plots=False,
                pretrained=True, optimizer="AdamW", lr0=0.0005, cos_lr=True, close_mosaic=0,
                # amp=False: Ultralytics' AMP self-check downloads a model; no downloads here.
                amp=False,
                **plan["augmentation"])
    plan["duration_seconds"] = round(time.perf_counter() - started)
    if args.device.startswith("cuda"):
        plan["vram_peak_bytes"] = torch.cuda.max_memory_allocated()
    weights = args.output / "train" / "weights"
    plan["weights"] = {name: digest(weights / name) for name in ("best.pt", "last.pt") if (weights / name).is_file()}
    (args.output / "run-manifest.json").write_text(json.dumps(plan, indent=1), encoding="utf-8")
    print(json.dumps({key: plan[key] for key in ("duration_seconds", "weights")}, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

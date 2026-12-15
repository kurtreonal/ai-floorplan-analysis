"""SD3: build a detector training dataset that matches inference, from approved labels.

Inputs are two exports from Admin > Symbol labelling > "Download approved labels":
one from a *training* set and one from a *validation* set. Only approved, current
pages are in an export, so no unapproved label or detector suggestion can enter the
dataset (AGENTS.md section 12). Page images are read from private processed storage
and hash-checked; nothing is written outside ``--output``.

Geometry is the inference geometry: pages larger than the app's 4096 px
normalization cap are shrunk the same way, then cut on the same dual-phase
256 px / stride 192 lattice the detector uses (``tile_positions``). Tiles stay
256 px; training resizes them to the 320 px model input, as inference does.

Per tile:
- a tile touching a skip area, an out-of-catalog symbol or a symbol the current
  80-class head lacks is dropped, because it cannot be supervised fully;
- a symbol at least half inside the tile is kept, clipped to the tile; a symbol
  less than half inside drops the tile (a neighbouring tile holds it);
- tiles with symbols are positives; empty tiles are candidate negatives. About
  ``--negative-fraction`` of the positive count is kept as hard negatives,
  preferring empty tiles where the detector suggested a symbol the labeller did
  not keep (a rejected detection), then a seeded random sample.

Training positives also get 90, 180 and 270 degree copies (flips and scale jitter
happen at train time). The manifest records every file hash, the source page and
revision hashes, the class map, drop counts and the hold-out check against the
approved split record: a training or validation page that is a test page stops the
build.

Example:
  backend/.venv/Scripts/python.exe scripts/prepare_sd3_dataset.py \
      --train-export D:/VED-private/.../labelling-set-2-export.json \
      --val-export D:/VED-private/.../labelling-set-3-export.json \
      --split-record D:/VED-private/.../sd0-split-approved-v2-20261211.json \
      --output storage/training/sd3-dataset-20261220
"""
from __future__ import annotations

import argparse
import hashlib
import json
import random
import sys
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

TILE = 256
STRIDE = 192
MODEL_INPUT = 320
PAGE_CAP = 4096
KEEP_VISIBLE = 0.5
DATASET_KIND = "ved-sd3-inference-matched-tiles-v1"


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def class_lookup(classes: dict[int, tuple[str, str]]) -> dict[str, int]:
    """Catalog legend name -> model class id (``"<name> [<entry>]"``, or a unique bare name)."""
    lookup = {f"{name} [{entry}]": class_id for class_id, (name, entry) in classes.items()}
    bare = Counter(name for name, _ in classes.values())
    for class_id, (name, _) in classes.items():
        if bare[name] == 1:
            lookup.setdefault(name, class_id)
    return lookup


def _overlap(box, tile_x, tile_y, size):
    x1, y1 = max(box[0], tile_x), max(box[1], tile_y)
    x2, y2 = min(box[2], tile_x + size), min(box[3], tile_y + size)
    return (x1, y1, x2, y2) if x2 > x1 and y2 > y1 else None


def tile_page(width: int, height: int, items: list[dict], lookup: dict[str, int], *,
              factor: float = 1.0) -> list[dict]:
    """Tile records for one page in detector pixels: positives, empties and drops."""
    from app.ai.floor_plan_interpretation.experimental_symbol_detector import tile_positions

    scaled_w, scaled_h = round(width * factor), round(height * factor)
    boxes = []
    for item in items:
        box = tuple(value * factor for value in (item["x"], item["y"], item["x"] + item["width"],
                                                 item["y"] + item["height"]))
        if item["kind"] == "ignore":
            boxes.append(("ignore", box, None))
        else:
            boxes.append(("symbol", box, lookup.get(item.get("catalog_legend_name") or "")))
    records = []
    # Same call as inference: the second lattice is added only within the default tile cap.
    for x, y in tile_positions(scaled_w, scaled_h, dual_phase=True):
        labels, reason = [], None
        for kind, box, class_id in boxes:
            part = _overlap(box, x, y, TILE)
            if part is None:
                continue
            if kind == "ignore":
                reason = "skip_area"
                break
            area = (box[2] - box[0]) * (box[3] - box[1])
            visible = (part[2] - part[0]) * (part[3] - part[1]) / area if area > 0 else 0
            if class_id is None:
                reason = "unmapped_symbol"
                break
            if visible < KEEP_VISIBLE:
                reason = "cut_symbol"
                break
            labels.append((class_id, (part[0] + part[2]) / 2 - x, (part[1] + part[3]) / 2 - y,
                           part[2] - part[0], part[3] - part[1]))
        status = "dropped" if reason else "positive" if labels else "empty"
        records.append({"x": x, "y": y, "status": status, "reason": reason, "labels": labels})
    return records


def choose_negatives(empties: list[dict], budget: int, suggestion_centres, seed: str) -> list[dict]:
    """Hard negatives first (an unkept detector suggestion lies in the tile), then random."""
    def has_rejected(tile):
        return any(tile["x"] <= cx < tile["x"] + TILE and tile["y"] <= cy < tile["y"] + TILE
                   for cx, cy in suggestion_centres)
    rng = random.Random(seed)
    hard = [tile for tile in empties if has_rejected(tile)]
    rng.shuffle(hard)
    rest = [tile for tile in empties if not has_rejected(tile)]
    rng.shuffle(rest)
    chosen = hard[:budget] + rest[:max(0, budget - len(hard))]
    for tile in chosen:
        tile["negative_origin"] = "rejected_detection" if tile in hard else "random_background"
    return chosen


def yolo_lines(labels, turns: int = 0) -> str:
    """YOLO label text, rotating centres by ``turns`` quarter turns counter-clockwise
    to match ``numpy.rot90(tile, turns)``."""
    lines = []
    for class_id, cx, cy, w, h in labels:
        for _ in range(turns):
            cx, cy, w, h = cy, TILE - cx, h, w
        lines.append(f"{class_id} {cx / TILE:.6f} {cy / TILE:.6f} {w / TILE:.6f} {h / TILE:.6f}")
    return "\n".join(lines) + ("\n" if lines else "")


def check_holdout(export: dict, split: str, record: dict) -> None:
    test = {row["sha256"] for row in record["test_pages"]}
    validation = {row["sha256"] for row in record["validation_pages"]}
    for page in export["approved_pages"]:
        if page["source_sha256"] in test:
            raise SystemExit(f"Refused: page {page['page_id']} is a sealed test page.")
        if split == "train" and page["source_sha256"] in validation:
            raise SystemExit(f"Refused: training page {page['page_id']} is a validation page.")
        if split == "val" and page["source_sha256"] not in validation:
            raise SystemExit(f"Refused: page {page['page_id']} is not in the approved validation split.")


def load_export(path: Path, purpose: str) -> tuple[dict, str]:
    raw = path.read_bytes()
    export = json.loads(raw)
    if export.get("format") != "ved-symbol-labelling-export-v1":
        raise SystemExit(f"{path.name}: not a labelling export.")
    if export["set"]["purpose"] != purpose:
        raise SystemExit(f"{path.name}: expected a {purpose} set, got {export['set']['purpose']}.")
    if not export["approved_pages"]:
        raise SystemExit(f"{path.name}: no approved pages yet.")
    return export, digest(raw)


def page_pixels(processed: Path, set_id: int, page: dict):
    import io

    import cv2
    import numpy as np
    from PIL import Image, ImageOps

    folder = processed.resolve() / "symbol-labelling" / str(set_id)
    matches = [path for path in folder.glob(f"{page['source_sha256']}.*") if path.suffix in (".jpg", ".png")]
    if len(matches) != 1:
        raise SystemExit(f"Page {page['page_id']}: stored image not found exactly once.")
    content = matches[0].read_bytes()
    if digest(content) != page["source_sha256"]:
        raise SystemExit(f"Page {page['page_id']}: stored image hash mismatch.")
    with Image.open(io.BytesIO(content)) as image:
        rgb = np.asarray(ImageOps.exif_transpose(image).convert("RGB"))
    if (rgb.shape[1], rgb.shape[0]) != (page["width"], page["height"]):
        raise SystemExit(f"Page {page['page_id']}: upright size differs from the labelled size.")
    factor = min(1.0, PAGE_CAP / max(rgb.shape[:2]))
    if factor < 1.0:
        rgb = cv2.resize(rgb, (round(rgb.shape[1] * factor), round(rgb.shape[0] * factor)),
                         interpolation=cv2.INTER_AREA)
    return rgb, factor


def suggestion_centres(processed: Path, set_id: int, page_id: int, factor: float):
    path = processed.resolve() / "symbol-labelling" / str(set_id) / "suggestions" / f"{page_id}.json"
    if not path.is_file():
        return []
    items = json.loads(path.read_text(encoding="utf-8"))["items"]
    return [((row["x"] + row["width"] / 2) * factor, (row["y"] + row["height"] / 2) * factor) for row in items]


def build(args, processed: Path | None = None) -> dict:
    import numpy as np
    from PIL import Image

    from app.ai.floor_plan_interpretation import multiclass_symbol_detector as runtime
    from app.core.config import get_processed_directory, get_settings

    if args.output.exists():
        raise SystemExit("Refusing to replace an existing dataset folder.")
    processed = processed or get_processed_directory(get_settings())
    classes = runtime.verify_artifacts()
    lookup = class_lookup(classes)
    record_raw = args.split_record.read_bytes()
    record = json.loads(record_raw)
    splits = {"train": load_export(args.train_export, "training"), "val": load_export(args.val_export, "validation")}
    for split, (export, _) in splits.items():
        check_holdout(export, split, record)
    groups = {split: {page["project_group"] for page in export["approved_pages"]}
              for split, (export, _) in splits.items()}
    if groups["train"] & groups["val"]:
        raise SystemExit(f"Refused: drawing sets in both training and validation: {sorted(groups['train'] & groups['val'])}")

    for folder in ("images/train", "labels/train", "images/val", "labels/val"):
        (args.output / folder).mkdir(parents=True)
    files, sources, drops, class_counts = [], [], Counter(), {"train": Counter(), "val": Counter()}

    def write(split, name, pixels, text):
        image_path = args.output / "images" / split / f"{name}.png"
        label_path = args.output / "labels" / split / f"{name}.txt"
        Image.fromarray(pixels).save(image_path, format="PNG")
        label_path.write_text(text, encoding="ascii")
        files.append({"split": split, "name": name, "image_sha256": digest(image_path.read_bytes()),
                      "label_sha256": digest(label_path.read_bytes())})

    for split, (export, export_sha) in splits.items():
        set_id = export["set"]["id"]
        for page in export["approved_pages"]:
            rgb, factor = page_pixels(processed, set_id, page)
            records = tile_page(page["width"], page["height"], page["items"], lookup, factor=factor)
            positives = [tile for tile in records if tile["status"] == "positive"]
            empties = [tile for tile in records if tile["status"] == "empty"]
            drops.update(tile["reason"] for tile in records if tile["status"] == "dropped")
            budget = round(len(positives) * args.negative_fraction)
            negatives = choose_negatives(empties, budget, suggestion_centres(processed, set_id, page["page_id"], factor)
                                         if split == "train" else [], seed=f"{page['source_sha256']}:{args.seed}")
            padded = np.zeros((rgb.shape[0] + TILE, rgb.shape[1] + TILE, 3), dtype=np.uint8)
            padded[:rgb.shape[0], :rgb.shape[1]] = rgb
            stem = f"p{page['page_id']}"
            for tile in positives + negatives:
                pixels = padded[tile["y"]:tile["y"] + TILE, tile["x"]:tile["x"] + TILE]
                name = f"{stem}-x{tile['x']}-y{tile['y']}"
                turns = (0, 1, 2, 3) if split == "train" and tile["status"] == "positive" and args.rotations else (0,)
                for turn in turns:
                    write(split, f"{name}-r{turn * 90}", np.ascontiguousarray(np.rot90(pixels, turn)),
                          yolo_lines(tile["labels"], turn))
                class_counts[split].update(label[0] for label in tile["labels"])
            sources.append({"split": split, "set_id": set_id, "page_id": page["page_id"],
                            "project_group": page["project_group"], "source_sha256": page["source_sha256"],
                            "revision_id": page["revision_id"], "payload_sha256": page["payload_sha256"],
                            "approved_by_user_id": page["approved_by_user_id"], "detector_factor": factor,
                            "positive_tiles": len(positives), "negative_tiles": len(negatives),
                            "hard_negative_tiles": sum(tile["negative_origin"] == "rejected_detection" for tile in negatives),
                            "empty_tiles_available": len(empties)})

    names = {class_id: name for class_id, (name, _) in classes.items()}
    if set(names) != set(range(len(names))):
        raise SystemExit("Model class ids are not contiguous.")
    (args.output / "data.yaml").write_text(json.dumps({
        "path": str(args.output.resolve()), "train": "images/train", "val": "images/val",
        "names": [names[class_id] for class_id in range(len(names))]}, indent=1), encoding="utf-8")
    manifest = {
        "kind": DATASET_KIND, "created_at": datetime.now(UTC).isoformat(),
        "base_profile": runtime.PROFILE, "base_checkpoint_sha256": runtime.CHECKPOINT_SHA256,
        "geometry": {"tile": TILE, "stride": STRIDE, "dual_phase": True, "model_input": MODEL_INPUT,
                     "page_cap": PAGE_CAP, "keep_visible_fraction": KEEP_VISIBLE},
        "augmentation_offline": "rot90 x3 on training positives" if args.rotations else "none",
        "negative_fraction": args.negative_fraction, "seed": args.seed,
        "exports": {split: {"set": export["set"], "sha256": sha} for split, (export, sha) in splits.items()},
        "split_record_sha256": digest(record_raw),
        "holdout_check": "passed: no test page; no validation page in training; no shared drawing set",
        "label_policy": "approved current revisions only; detector suggestions never enter labels",
        "classes": [{"id": class_id, "label": names[class_id], "legend_entry": classes[class_id][1],
                     "train_instances": class_counts["train"][class_id], "val_instances": class_counts["val"][class_id]}
                    for class_id in sorted(names)],
        "dropped_tiles": dict(drops), "sources": sources, "files": files,
    }
    (args.output / "manifest.json").write_text(json.dumps(manifest, indent=1), encoding="utf-8")
    return manifest


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--train-export", type=Path, required=True)
    parser.add_argument("--val-export", type=Path, required=True)
    parser.add_argument("--split-record", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--negative-fraction", type=float, default=0.10)
    parser.add_argument("--seed", type=int, default=20261215)
    parser.add_argument("--no-rotations", dest="rotations", action="store_false")
    args = parser.parse_args()
    if not 0 <= args.negative_fraction <= 1:
        parser.error("--negative-fraction must be between 0 and 1")
    manifest = build(args)
    count = Counter(row["split"] for row in manifest["files"])
    print(f"Dataset {args.output}: {count['train']} training and {count['val']} validation tiles; "
          f"dropped {manifest['dropped_tiles']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""Build training tiles and frozen test pages for the furniture detector, from made-up plans only.

Every picture comes from ``furniture_plans.make_page`` (drawn by code, complete labels).
No uploaded plan, no client drawing and no downloaded dataset goes in, so nothing here
needs a label approval (AGENTS.md section 12) and the result has no licence question.

Three things can be built, each into a new folder:

``tiles``  training and validation tiles. Furniture is far larger than a device sign, so
           the scale is chosen for it: a page is resized to about 80 pixels per metre
           (56 to 117, because the scale of an upload is never exactly known) and cut into
           640 px tiles. One tile then shows about 8 m, a whole room with its walls, a
           chair is about 36 px wide and a double bed about 160 px. A piece at least half
           inside a tile keeps its label, cut to the tile; a smaller part gets none, as a
           neighbouring tile shows the whole piece. A few tiles are cut at a clearly wrong
           scale and carry no labels at all: that teaches the model how large a piece is,
           which keeps it silent on huge letters and lets the scale of a page be found.
``test``   whole pages for scoring, in three groups that never mix with training:
           ``new_plans`` (new pages, known drawing styles), ``new_styles`` (every piece in
           a style training never uses) and ``no_furniture`` (plans without furniture).
``tune``   the same kind of whole pages with other seeds and known styles only, to look at
           mistakes and to choose the score limit, so the frozen test stays untouched.

The work is gentle, because this PC has gone off by itself under load: a worker rests after
every page as long as it worked (``--rest``), and waits while the PC holds its processor back.

Without ``--write`` nothing is written: the plan is printed and one page is drawn as a check.
A folder that exists is never replaced. ``manifest.json`` records the seeds, the settings,
the SHA-256 of the drawing code and of every file.

Example:
  backend/.venv/Scripts/python.exe scripts/prepare_furniture_dataset.py tiles \
      --pages 1200 --val-pages 60 --output storage/training/furniture-tiles-v1 --write
"""
from __future__ import annotations

import argparse
import functools
import hashlib
import json
import math
import sys
import time
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from datetime import UTC, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import cv2  # noqa: E402
import numpy as np  # noqa: E402

import furniture_plans as plans  # noqa: E402
from furniture_shapes import CLASS_INDEX, CLASSES  # noqa: E402
from pc_load import ProcessorSpeed, wait_while_held_back  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
TILE = 640
INPUT_PIXELS_PER_METER = 80.0
SCALE_SPREAD = 0.38              # natural logarithm: 80 px/m becomes 55 to 117
WRONG_SCALE_SHARE = 0.07         # tiles without labels at a scale that no trained tile has
WRONG_SCALES = ((2.6, 5.0), (0.2, 0.38))                    # times 80 px/m: far too large, far too small
KEEP_VISIBLE = 0.5
SMALLEST_SIDE = 6.0
TILES_KIND = "ved-furniture-tiles-v1"
TEST_KIND = "ved-furniture-test-pages-v1"
# How much a tile is worth aiming at a piece: rooms hold many chairs and few corner sofas.
AIM = {"chair": 1.0, "table": 2.0, "storage": 2.0, "toilet": 2.5, "wash_basin": 2.5, "bed_single": 4.0, "kitchen_sink": 4.0, "stove": 4.0, "fridge": 4.0,
       "washing_machine": 4.0, "plant": 3.0, "sofa": 5.0, "armchair": 5.0, "shower": 5.0, "table_round": 6.0, "bed_double": 7.0, "bathtub": 9.0, "sofa_corner": 14.0}
# Seeds never overlap, so a test page can never be a training page.
TRAIN_SEEDS, VAL_SEEDS = 1_000_000, 5_000_000
TEST_SEEDS = {"new_plans": 7_000_000, "new_styles": 8_000_000, "no_furniture": 9_000_000}
TUNE_SEEDS = {"new_plans": 6_000_000, "no_furniture": 6_500_000}


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def code_digests() -> dict:
    folder = Path(__file__).resolve().parent          # line ends differ between a fresh checkout and an edited file
    return {name: digest((folder / name).read_bytes().replace(b"\r\n", b"\n")) for name in ("furniture_shapes.py", "furniture_plans.py", Path(__file__).name)}


def turn_tile(tile, labels, quarter_turns):
    """Turn a square tile and its labels by 90 degree steps, clockwise."""
    side = tile.shape[0]
    for _ in range(quarter_turns % 4):
        tile = np.rot90(tile, k=-1)
        turned = []
        for name, (x0, y0, x1, y1), ends in labels:
            turned.append((name, (side - y1, x0, side - y0, x1), [(side - y, x) for x, y in ends] if ends else None))
        labels = turned
    return np.ascontiguousarray(tile), labels


def labels_in_window(labels, scale, left, top, size=TILE):
    """Labels for one tile, in tile pixels. A piece less than half inside gets no label."""
    kept = []
    for row in labels:
        x0, y0, x1, y1 = (value * scale for value in row["box"])
        a, b, c, d = max(x0 - left, 0), max(y0 - top, 0), min(x1 - left, size), min(y1 - top, size)
        if c - a < SMALLEST_SIDE or d - b < SMALLEST_SIDE:
            continue
        if (c - a) * (d - b) < KEEP_VISIBLE * (x1 - x0) * (y1 - y0):
            continue
        ends = None
        if row["back"] is not None:
            ends = [(x * scale - left, y * scale - top) for x, y in (row["back"], row["front"])]
        kept.append((row["name"], (a, b, c, d), ends))
    return kept


def pose_lines(labels, size=TILE):
    """Ultralytics pose text: class, box, then the back and the front point of the piece.

    A point has visibility 0 (not trained) when the piece has no direction or the point is outside.
    """
    lines = []
    for name, (x0, y0, x1, y1), ends in labels:
        values = [(x0 + x1) / 2 / size, (y0 + y1) / 2 / size, (x1 - x0) / size, (y1 - y0) / size]
        points = []
        inside = ends is not None and all(-0.5 <= value <= size + 0.5 for point in ends for value in point)
        for x, y in ends if inside else ((0.0, 0.0), (0.0, 0.0)):
            points += [min(max(x / size, 0.0), 1.0), min(max(y / size, 0.0), 1.0), 2 if inside else 0]
        text = " ".join(f"{value:.6f}" for value in values)
        text += "".join(f" {value}" if index % 3 == 2 else f" {value:.6f}" for index, value in enumerate(points))
        lines.append(f"{CLASS_INDEX[name]} {text}")
    return lines


def choose_windows(width, height, labels, scale, rng, limit, empty_share):
    """Tile corners: most aim at a piece, rare kinds first; some aim at a place without any; none is a near copy of another."""
    spare_x, spare_y = max(0, width - TILE), max(0, height - TILE)
    area = max(1.0, width * height / TILE ** 2)
    limit = int(min(limit, math.ceil(area * 1.6)))
    chosen = []
    boxes = np.array([row["box"] for row in labels], dtype=float).reshape(-1, 4) * scale
    aim = np.array([AIM[row["name"]] for row in labels])
    for _ in range(limit * 14):
        if len(chosen) >= limit:
            break
        if labels and rng.random() > empty_share:
            x0, y0, x1, y1 = boxes[int(rng.choice(len(labels), p=aim / aim.sum()))]
            left = (x0 + x1) / 2 - rng.uniform(0.15, 0.85) * TILE
            top = (y0 + y1) / 2 - rng.uniform(0.15, 0.85) * TILE
        else:
            for _again in range(8):            # stairs, text, tables and other drawings are worth seeing on their own
                left, top = rng.uniform(0, spare_x), rng.uniform(0, spare_y)
                if not ((boxes[:, 0] < left + TILE) & (boxes[:, 2] > left) & (boxes[:, 1] < top + TILE) & (boxes[:, 3] > top)).any():
                    break
        left, top = int(min(max(left, 0), spare_x)), int(min(max(top, 0), spare_y))
        if all(max(abs(left - x), abs(top - y)) > TILE * 0.33 for x, y in chosen):
            chosen.append((left, top))
    return chosen or [(0, 0)]


def resize_page(image, scale):
    size = (max(1, round(image.shape[1] * scale)), max(1, round(image.shape[0] * scale)))
    return cv2.resize(image, size, interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC)


def tile_at(resized, left, top):
    tile = resized[top:top + TILE, left:left + TILE]
    if tile.shape[:2] == (TILE, TILE):
        return tile
    return cv2.copyMakeBorder(tile, 0, TILE - tile.shape[0], 0, TILE - tile.shape[1], cv2.BORDER_CONSTANT, value=(255, 255, 255))


def cut_tiles(page, rng, *, limit=6, empty_share=0.16):
    """``(tile, labels)`` for one page at the detector's scale."""
    scale = INPUT_PIXELS_PER_METER * math.exp(rng.uniform(-SCALE_SPREAD, SCALE_SPREAD)) / page.pixels_per_meter
    resized = resize_page(page.image, scale)
    result = []
    for left, top in choose_windows(resized.shape[1], resized.shape[0], page.labels, scale, rng, limit, empty_share):
        labels = labels_in_window(page.labels, scale, left, top)
        result.append(turn_tile(tile_at(resized, left, top), labels, int(rng.integers(4)) if rng.random() < 0.5 else 0))
    return result


def wrong_scale_tile(page, rng):
    """One tile at a scale the detector never works at, so without labels; None when it would show only paper."""
    low, high = WRONG_SCALES[int(rng.random() < 0.35)]
    scale = INPUT_PIXELS_PER_METER * math.exp(rng.uniform(math.log(low), math.log(high))) / page.pixels_per_meter
    height, width = page.image.shape[:2]
    for _ in range(12):                                             # cut first, resize after: a page this large would not fit in memory
        side = TILE / scale
        left, top = rng.uniform(0, max(0.0, width - side)), rng.uniform(0, max(0.0, height - side))
        part = page.image[int(top):int(top + side) + 1, int(left):int(left + side) + 1]
        if part.min(axis=2).std() > 12:
            return tile_at(resize_page(part, scale), 0, 0)
    return None


def tile_job(task):
    """One page to tiles on disk. Runs in a worker process."""
    folder, split, seed, furnished, limit = task
    cv2.setNumThreads(1)
    page = plans.make_page(seed, furnished=furnished)
    rng = np.random.default_rng([seed, 77])
    rows = []
    tiles = [(tile, labels, "tile") for tile, labels in cut_tiles(page, rng, limit=limit)]
    if rng.random() < WRONG_SCALE_SHARE * len(tiles) and (tile := wrong_scale_tile(page, rng)) is not None:
        tiles.append((tile, [], "wrong scale"))
    for index, (tile, labels, what) in enumerate(tiles):
        name = f"p{seed}-{index}"
        picture = cv2.imencode(".jpg", tile, [cv2.IMWRITE_JPEG_QUALITY, 93])[1].tobytes()
        text = ("\n".join(pose_lines(labels)) + "\n").encode() if labels else b""
        (folder / "images" / split / f"{name}.jpg").write_bytes(picture)
        (folder / "labels" / split / f"{name}.txt").write_bytes(text)
        rows.append({"name": name, "split": split, "what": what, "page_kind": page.kind, "image_sha256": digest(picture), "label_sha256": digest(text),
                     "classes": dict(Counter(row[0] for row in labels))})
    return rows


def test_job(task):
    """One whole page with its labels, for scoring."""
    folder, group, seed, first = task
    cv2.setNumThreads(1)
    page = plans.make_page(seed, kept_apart=group == "new_styles", furnished=group != "no_furniture")
    picture = cv2.imencode(".jpg", page.image, [cv2.IMWRITE_JPEG_QUALITY, 95])[1].tobytes()
    name = f"{group}-{seed - first:03d}.jpg"
    (folder / "pages" / name).write_bytes(picture)
    return {"file": name, "group": group, "seed": seed, "kind": page.kind, "home": page.home, "width": page.image.shape[1], "height": page.image.shape[0],
            "pixels_per_meter": round(page.pixels_per_meter, 4), "image_sha256": digest(picture), "labels": page.labels}


@functools.cache
def processor_speed():
    return ProcessorSpeed()                                         # one for each worker process


def gentle(job, rest, task):
    """One page, then a rest for the processor, and a longer one while the PC protects itself."""
    started = time.monotonic()
    result = job(task)
    time.sleep((time.monotonic() - started) * rest)
    wait_while_held_back(processor_speed())
    return result


def run_jobs(job, tasks, workers, rest=0.0):
    job = functools.partial(gentle, job, rest)
    if workers == 1:
        return [job(task) for task in tasks]
    with ProcessPoolExecutor(max_workers=workers) as pool:
        return list(pool.map(job, tasks, chunksize=4))


def build_tiles(args) -> dict:
    empty_every = max(2, round(1 / args.empty_pages)) if args.empty_pages else 0
    tasks = []
    for split, first, count in (("train", TRAIN_SEEDS + args.first_page, args.pages), ("val", VAL_SEEDS, args.val_pages)):
        for index in range(count):
            furnished = not empty_every or index % empty_every != empty_every - 1
            tasks.append((args.output, split, first + index, furnished, args.tiles_per_page if furnished else 2))
        for kind in ("images", "labels"):
            (args.output / kind / split).mkdir(parents=True)
    rows = [row for result in run_jobs(tile_job, tasks, args.workers, args.rest) for row in result]
    counts = {split: Counter() for split in ("train", "val")}
    for row in rows:
        counts[row["split"]].update(row["classes"])
    data = {"path": str(args.output.resolve()), "train": "images/train", "val": "images/val", "names": dict(enumerate(CLASSES)),
            "kpt_shape": [2, 3], "flip_idx": [0, 1], "kpt_oks_sigmas": [0.12, 0.12]}
    (args.output / "data.yaml").write_text(json.dumps(data, indent=1), encoding="utf-8")   # JSON is valid YAML
    return {"kind": TILES_KIND, "tile": TILE, "input_pixels_per_meter": INPUT_PIXELS_PER_METER, "scale_spread": SCALE_SPREAD,
            "keep_visible": KEEP_VISIBLE, "wrong_scale_share": WRONG_SCALE_SHARE, "wrong_scales": WRONG_SCALES, "aim": AIM,
            "pages": {"train": args.pages, "val": args.val_pages},
            "seeds": {"train": TRAIN_SEEDS + args.first_page, "val": VAL_SEEDS}, "share_of_pages_without_furniture": args.empty_pages,
            "tiles": {split: sum(row["split"] == split for row in rows) for split in counts},
            "empty_tiles": {split: sum(row["split"] == split and not row["classes"] for row in rows) for split in counts},
            "wrong_scale_tiles": {split: sum(row["split"] == split and row["what"] == "wrong scale" for row in rows) for split in counts},
            "pieces": {split: {name: counts[split][name] for name in CLASSES} for split in counts},
            "data_yaml_sha256": digest((args.output / "data.yaml").read_bytes()), "files": rows}


def build_test(args) -> dict:
    (args.output / "pages").mkdir(parents=True)
    seeds = TEST_SEEDS if args.what == "test" else TUNE_SEEDS
    tasks = [(args.output, group, first + index, first) for group, first in seeds.items()
             for index in range(args.empty_test_pages if group == "no_furniture" else args.pages)]
    rows = run_jobs(test_job, tasks, args.workers, args.rest)
    (args.output / "pages.json").write_text(json.dumps(rows), encoding="utf-8")
    pieces = {group: Counter(label["name"] for row in rows if row["group"] == group for label in row["labels"]) for group in seeds}
    return {"kind": TEST_KIND, "frozen": args.what == "test", "seeds": seeds, "pages": dict(Counter(row["group"] for row in rows)),
            "pieces": {group: {name: counts[name] for name in CLASSES} for group, counts in pieces.items()},
            "pages_json_sha256": digest((args.output / "pages.json").read_bytes()),
            "rule": "Never train on these pages, and never choose classes, styles or thresholds with them." if args.what == "test"
            else "For looking at mistakes and choosing the score limit. Never trained on, never reported as the result."}


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("what", choices=("tiles", "test", "tune"))
    parser.add_argument("--output", type=Path, required=True, help="New folder (must not exist), inside storage/training/.")
    parser.add_argument("--pages", type=int, default=1200, help="Training pages, or test pages per furnished group.")
    parser.add_argument("--val-pages", type=int, default=60)
    parser.add_argument("--first-page", type=int, default=0, help="Skip this many training seeds, for a set with new pages.")
    parser.add_argument("--tiles-per-page", type=int, default=6)
    parser.add_argument("--empty-pages", type=float, default=0.08, help="Share of training pages without any furniture.")
    parser.add_argument("--empty-test-pages", type=int, default=50)
    parser.add_argument("--workers", type=int, default=2)
    parser.add_argument("--rest", type=float, default=1.0, help="Seconds of rest for every second of work, 0 to 5.")
    parser.add_argument("--write", action="store_true", help="Really write the folder.")
    args = parser.parse_args(argv)
    args.output = args.output if args.output.is_absolute() else ROOT / args.output
    if args.output.exists():
        parser.error("Refusing to replace an existing folder.")
    if (ROOT / "storage" / "training").resolve() not in args.output.resolve().parents:
        parser.error("Write to storage/training/ only: it is private and Git-ignored.")
    if not 1 <= args.pages <= 100_000 or not 0 <= args.val_pages <= 5_000 or not 1 <= args.workers <= 6 or \
            not 0 <= args.empty_pages < 0.6 or not 0 <= args.rest <= 5:
        parser.error("pages, val-pages, workers, empty-pages or rest is out of range")
    sample = plans.make_page(TRAIN_SEEDS + args.first_page)
    plan = {"what": args.what, "output": str(args.output), "pages": args.pages, "workers": args.workers, "classes": list(CLASSES),
            "source": "made-up plans drawn by scripts/furniture_plans.py; no uploaded, client or downloaded picture",
            "one_page_as_a_check": {"kind": sample.kind, "size": list(sample.image.shape[1::-1]), "pieces": len(sample.labels)}}
    print(json.dumps(plan, indent=1))
    if not args.write:
        print("Dry run: nothing written. Add --write to build it.")
        return 0
    args.output.mkdir(parents=True)
    started = datetime.now(UTC)
    result = build_tiles(args) if args.what == "tiles" else build_test(args)
    manifest = {"created_at": started.isoformat(), "seconds": round((datetime.now(UTC) - started).total_seconds()), "classes": list(CLASSES),
                "source": plan["source"], "code_sha256": code_digests(), **result}
    (args.output / "manifest.json").write_text(json.dumps(manifest, indent=1), encoding="utf-8")
    print(json.dumps({key: manifest[key] for key in ("seconds", "pages", "tiles", "empty_tiles", "wrong_scale_tiles", "pieces") if key in manifest}, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

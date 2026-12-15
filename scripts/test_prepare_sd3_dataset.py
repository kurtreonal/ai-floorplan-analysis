import hashlib
import json
import sys
from argparse import Namespace
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))

from prepare_sd3_dataset import (  # noqa: E402
    TILE,
    build,
    check_holdout,
    choose_negatives,
    class_lookup,
    tile_page,
    yolo_lines,
)
from train_sd3_detector import validate_dataset  # noqa: E402

LOOKUP = {"Outlet [s:L1]": 3, "Switch [s:L2]": 5}


def symbol(x, y, name="Outlet [s:L1]", w=20, h=20):
    return {"kind": "symbol", "x": x, "y": y, "width": w, "height": h, "catalog_legend_name": name}


def by_origin(records):
    return {(row["x"], row["y"]): row for row in records}


def test_class_lookup_uses_full_names_and_only_unique_bare_names():
    lookup = class_lookup({0: ("Home run", "a:L1"), 1: ("Home run", "b:L1"), 2: ("Panel", "c:L4")})
    assert lookup["Home run [a:L1]"] == 0 and lookup["Home run [b:L1]"] == 1
    assert "Home run" not in lookup and lookup["Panel"] == 2


def test_tiles_follow_the_inference_lattice_and_drop_what_cannot_be_supervised():
    records = by_origin(tile_page(640, 448, [symbol(20, 20)], LOOKUP))
    assert (0, 0) in records and (192, 0) in records and (384, 192) in records   # stride 192, final edge
    assert (128, 128) in records                                                # dual-phase lattice
    first = records[(0, 0)]
    assert first["status"] == "positive" and first["labels"] == [(3, 30, 30, 20, 20)]
    kept = by_origin(tile_page(640, 448, [symbol(185, 20, w=20)], LOOKUP))[(192, 0)]
    assert kept["labels"] == [(3, 6.5, 30, 13, 20)]                              # 13 of 20 px inside: clipped
    cut = by_origin(tile_page(640, 448, [symbol(180, 20, w=20)], LOOKUP))[(192, 0)]
    assert cut["status"] == "dropped" and cut["reason"] == "cut_symbol"           # only 8 of 20 px inside
    unmapped = by_origin(tile_page(640, 448, [symbol(20, 20, name="CCTV dome")], LOOKUP))[(0, 0)]
    assert unmapped["reason"] == "unmapped_symbol"
    skip = by_origin(tile_page(640, 448, [{"kind": "ignore", "x": 0, "y": 0, "width": 30, "height": 30}], LOOKUP))
    assert skip[(0, 0)]["reason"] == "skip_area" and skip[(384, 192)]["status"] == "empty"


def test_labels_rotate_with_the_tile_pixels():
    pixels = np.zeros((TILE, TILE), dtype=np.uint8)
    pixels[40, 100] = 255                                         # row 40 (y), column 100 (x)
    for turns in range(4):
        cls, cx, cy, _, _ = yolo_lines([(1, 100.5, 40.5, 4, 2)], turns).split()
        row, col = np.argwhere(np.rot90(pixels, turns))[0]
        assert abs(float(cx) * TILE - (col + 0.5)) < 1e-3 and abs(float(cy) * TILE - (row + 0.5)) < 1e-3
    assert yolo_lines([(1, 10, 20, 4, 2)], 1).split()[3:] == [f"{2 / TILE:.6f}", f"{4 / TILE:.6f}"]


def test_hard_negatives_come_first_then_seeded_random_background():
    empties = [{"x": x, "y": 0} for x in (0, 192, 384, 576)]
    chosen = choose_negatives(empties, 2, [(100, 10)], seed="a")    # only the tile at x=0 holds it
    assert chosen[0]["x"] == 0 and chosen[0]["negative_origin"] == "rejected_detection"
    assert chosen[1]["negative_origin"] == "random_background"
    again = choose_negatives([{"x": x, "y": 0} for x in (0, 192, 384, 576)], 2, [(100, 10)], seed="a")
    assert [row["x"] for row in again] == [row["x"] for row in chosen]


def test_holdout_check_refuses_test_and_misplaced_validation_pages():
    record = {"test_pages": [{"sha256": "t"}], "validation_pages": [{"sha256": "v"}]}
    with pytest.raises(SystemExit):
        check_holdout({"approved_pages": [{"page_id": 1, "source_sha256": "t"}]}, "train", record)
    with pytest.raises(SystemExit):
        check_holdout({"approved_pages": [{"page_id": 2, "source_sha256": "v"}]}, "train", record)
    with pytest.raises(SystemExit):
        check_holdout({"approved_pages": [{"page_id": 3, "source_sha256": "x"}]}, "val", record)
    check_holdout({"approved_pages": [{"page_id": 4, "source_sha256": "v"}]}, "val", record)


def _page(processed, set_id, page_id, group, seed, label_name):
    pixels = np.full((448, 640, 3), 255, dtype=np.uint8)
    pixels[25:45, 25:45] = seed                                  # one dark "symbol"
    folder = processed / "symbol-labelling" / str(set_id)
    folder.mkdir(parents=True, exist_ok=True)
    temporary = folder / "page.png"
    Image.fromarray(pixels).save(temporary)
    sha = hashlib.sha256(temporary.read_bytes()).hexdigest()
    temporary.rename(folder / f"{sha}.png")
    return {"page_id": page_id, "project_group": group, "source_sha256": sha, "width": 640, "height": 448,
            "revision_id": page_id, "payload_sha256": "p" * 64, "approved_by_user_id": 9,
            "items": [symbol(25, 25, name=label_name)]}


def test_end_to_end_dataset_is_inference_matched_and_tamper_evident(tmp_path):
    from app.ai.floor_plan_interpretation import multiclass_symbol_detector as runtime

    classes = runtime.verify_artifacts()
    name, entry = classes[2]
    label_name = f"{name} [{entry}]"
    processed = tmp_path / "processed"
    train_page = _page(processed, 2, 15, "set-02", 0, label_name)
    val_page = _page(processed, 3, 70, "set-21", 40, label_name)
    exports = {}
    for key, set_id, purpose, page in (("train", 2, "training", train_page), ("val", 3, "validation", val_page)):
        exports[key] = tmp_path / f"{key}.json"
        exports[key].write_text(json.dumps({"format": "ved-symbol-labelling-export-v1",
                                            "set": {"id": set_id, "name": key, "purpose": purpose},
                                            "approved_pages": [page], "pending_pages": []}))
    record = tmp_path / "split.json"
    record.write_text(json.dumps({"test_pages": [{"sha256": "0" * 64}],
                                  "validation_pages": [{"sha256": val_page["source_sha256"]}]}))
    output = tmp_path / "dataset"
    args = Namespace(train_export=exports["train"], val_export=exports["val"], split_record=record, output=output,
                     negative_fraction=1.0, seed=1, rotations=True)
    manifest = build(args, processed=processed)
    train_files = [row for row in manifest["files"] if row["split"] == "train"]
    assert len(train_files) == 4 + 1                              # positive tile x 4 turns + 1 negative
    assert manifest["classes"][2]["train_instances"] == 1 and manifest["classes"][2]["val_instances"] == 1
    assert (output / "labels/train/p15-x0-y0-r0.txt").read_text().startswith("2 0.136719 0.136719")
    assert json.loads((output / "data.yaml").read_text())["names"][2] == name
    assert validate_dataset(output, base_checkpoint_sha256=runtime.CHECKPOINT_SHA256)["kind"] == manifest["kind"]
    (output / "labels/train/p15-x0-y0-r0.txt").write_text("")
    with pytest.raises(ValueError):
        validate_dataset(output, base_checkpoint_sha256=runtime.CHECKPOINT_SHA256)
    with pytest.raises(SystemExit):
        build(args, processed=processed)                          # never replaces a dataset

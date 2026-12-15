import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))

from register_labelling_set import training_entries  # noqa: E402
from suggest_labelling_labels import to_suggestions  # noqa: E402


def test_suggestions_scale_back_clamp_and_put_uncertain_first():
    rows = [{"bbox": [10, 10, 20, 30], "class_id": 2, "score": 0.95},
            {"bbox": [45, 5, 60, 12], "class_id": 7, "score": 0.55},
            {"bbox": [1, 1, 1.5, 1.5], "class_id": 2, "score": 0.80}]
    items = to_suggestions(rows, factor=0.5, width=100, height=50, legends={2: 11, 7: 12})
    assert [item.score for item in items] == [0.55, 0.95]        # tiny box dropped, low score first
    assert [item.id for item in items] == ["s0001", "s0002"]
    first = items[0]
    assert (first.x, first.y, first.width, first.height) == (90, 10, 10, 14)  # 120 clamped to width 100
    assert (first.catalog_legend_id, first.model_class_id) == (12, 7)


def test_training_entries_use_only_training_sets_and_skip_untitled_scans():
    record = {"train": ["set-02"], "unassigned_drive_ids": ["scan"],
              "test_pages": [{"drive_id": "t"}], "validation_pages": [{"drive_id": "v"}]}
    manifest = {"files": [
        {"drive_id": "a", "drive_name": "2-powerlayout.jpg", "sha256": "1"},
        {"drive_id": "b", "drive_name": "2-legends.jpg", "sha256": "2"},
        {"drive_id": "c", "drive_name": "21-layout", "sha256": "3"},
        {"drive_id": "scan", "drive_name": "CamScanner 9-11-26 12.50_6.jpg", "sha256": "4"}]}
    entries = training_entries(record, manifest)
    assert [(row["drive_id"], row["set"], row["kind"]) for row in entries] == [
        ("a", "set-02", "layout"), ("b", "set-02", "legend")]
    with pytest.raises(ValueError):
        training_entries(record, {"files": [{"drive_id": "t", "drive_name": "2-layout", "sha256": "5"}]})

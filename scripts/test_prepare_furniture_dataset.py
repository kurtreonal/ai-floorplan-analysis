import json
import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))

import prepare_furniture_dataset as data  # noqa: E402
import train_furniture_detector as trainer  # noqa: E402
from furniture_shapes import CLASS_INDEX, CLASSES  # noqa: E402


def label(box, name="chair", back=None, front=None):
    return {"name": name, "style": "square", "box": list(box), "back": back, "front": front}


@pytest.fixture
def storage(tmp_path, monkeypatch):
    """A made-up repository, so the tests never write into the real storage folder."""
    monkeypatch.setattr(data, "ROOT", tmp_path)
    monkeypatch.setattr(trainer, "ROOT", tmp_path)
    folder = tmp_path / "storage" / "training"
    folder.mkdir(parents=True)
    return folder


def test_a_piece_less_than_half_inside_a_tile_gets_no_label():
    kept = data.labels_in_window([label((600, 0, 680, 100))], 1.0, 0, 0)
    assert kept == [("chair", (600, 0, 640, 100), None)]                       # exactly half: kept and cut
    assert data.labels_in_window([label((610, 0, 690, 100))], 1.0, 0, 0) == []  # 30 of 80 px inside
    scaled = data.labels_in_window([label((100, 100, 140, 160), back=[120, 100], front=[120, 160])], 2.0, 50, 60)
    assert scaled == [("chair", (150, 140, 230, 260), [(190, 140), (190, 260)])]


def test_pose_lines_hide_points_that_are_unknown_or_outside():
    with_points, without, outside = data.pose_lines([
        ("toilet", (0, 0, 64, 128), [(32, 0), (32, 128)]), ("table", (0, 0, 64, 64), None), ("sofa", (0, 0, 64, 64), [(32, -40), (32, 64)])])
    assert with_points == f"{CLASS_INDEX['toilet']} 0.050000 0.100000 0.100000 0.200000 0.050000 0.000000 2 0.050000 0.200000 2"
    assert without.endswith("0.000000 0.000000 0 0.000000 0.000000 0")
    assert outside.endswith("0.000000 0.000000 0 0.000000 0.000000 0")


def test_turning_a_tile_turns_its_labels_with_the_pixels():
    tile = np.zeros((data.TILE, data.TILE, 3), dtype=np.uint8)
    tile[40:60, 100:180] = 255
    rows = [("sofa", (100, 40, 180, 60), [(140, 40), (140, 60)])]
    for turns in range(4):
        picture, labels = data.turn_tile(tile, rows, turns)
        x0, y0, x1, y1 = (int(value) for value in labels[0][1])
        assert picture[y0:y1, x0:x1].min() == 255 and int((picture[..., 0] == 255).sum()) == (x1 - x0) * (y1 - y0)
        back, front = labels[0][2]
        assert {tuple(back), tuple(front)} <= {(x, y) for x in ((x0 + x1) / 2, x0, x1) for y in ((y0 + y1) / 2, y0, y1)}


def test_seeds_of_training_tuning_and_test_never_meet():
    ranges = [(data.TRAIN_SEEDS, 100_000), (data.VAL_SEEDS, 5_000), *((first, 100_000) for first in [*data.TEST_SEEDS.values(), *data.TUNE_SEEDS.values()])]
    ranges.sort()
    for (first, count), (following, _count) in zip(ranges, ranges[1:], strict=False):
        assert first + count <= following


def test_dry_run_writes_nothing_and_wrong_folders_are_refused(storage, capsys):
    assert data.main(["tiles", "--pages", "1", "--val-pages", "1", "--output", "storage/training/new"]) == 0
    assert "Dry run" in capsys.readouterr().out and not (storage / "new").exists()
    (storage / "old").mkdir()
    for output in ("storage/training/old", "docs/pages"):
        with pytest.raises(SystemExit):
            data.main(["tiles", "--output", output])


def test_built_tiles_pass_the_trainer_and_changes_are_noticed(storage, capsys):
    assert data.main(["tiles", "--pages", "2", "--val-pages", "1", "--empty-pages", "0", "--tiles-per-page", "2", "--workers", "1",
                      "--output", "storage/training/tiles", "--write"]) == 0
    folder = storage / "tiles"
    manifest = trainer.validate_dataset(folder)
    assert manifest["tiles"]["train"] >= 2 and manifest["tiles"]["val"] >= 1 and set(manifest["code_sha256"]) >= {"furniture_plans.py", "furniture_shapes.py"}
    settings = json.loads((folder / "data.yaml").read_text(encoding="utf-8"))
    assert settings["names"] == {str(index): name for index, name in enumerate(CLASSES)} and settings["kpt_shape"] == [2, 3]
    weights = storage / "start.pt"
    weights.write_bytes(b"weights")
    assert trainer.main(["--dataset", str(folder), "--output", "storage/training/run", "--weights", str(weights)]) == 0
    assert "nothing trained" in capsys.readouterr().out and not (storage / "run").exists()
    first = next((folder / "labels" / "train").iterdir())
    first.write_text("0 0.5 0.5 0.1 0.1 0 0 0 0 0 0\n", encoding="utf-8")
    with pytest.raises(ValueError, match="Dataset file changed"):
        trainer.validate_dataset(folder)
    first.unlink()
    with pytest.raises(ValueError, match="added or removed"):
        trainer.validate_dataset(folder)


def test_frozen_test_pages_can_never_be_trained_on(storage, capsys):
    assert data.main(["test", "--pages", "1", "--empty-test-pages", "1", "--workers", "1", "--output", "storage/training/frozen", "--write"]) == 0
    manifest = json.loads((storage / "frozen" / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["frozen"] and manifest["pages"] == {"new_plans": 1, "new_styles": 1, "no_furniture": 1}
    assert sum(manifest["pieces"]["no_furniture"].values()) == 0
    with pytest.raises(ValueError, match="never trained on"):
        trainer.validate_dataset(storage / "frozen")


def test_trainer_refuses_missing_weights_other_folders_and_old_runs(storage):
    assert data.main(["tiles", "--pages", "1", "--val-pages", "1", "--empty-pages", "0", "--tiles-per-page", "1", "--workers", "1",
                      "--output", "storage/training/tiles", "--write"]) == 0
    weights = storage / "start.pt"
    weights.write_bytes(b"weights")
    (storage / "done").mkdir()
    common = ["--dataset", "storage/training/tiles", "--weights", str(weights)]
    for extra in (["--output", "storage/training/run", "--weights", str(storage / "none.pt")], ["--output", "elsewhere/run"],
                  ["--output", "storage/training/done"], ["--output", "storage/training/run", "--resume"], ["--output", "storage/training/run", "--epochs", "0"]):
        with pytest.raises(SystemExit):
            trainer.main([*common, *extra])


@pytest.mark.parametrize(("answer", "celsius"), [("46.20\n", 46), ("71\n", 71), ("[N/A]\n", None), ("", None)])
def test_the_card_temperature_is_read_in_every_form_or_reported_as_unknown(monkeypatch, answer, celsius):
    monkeypatch.setattr(trainer.subprocess, "run", lambda *_args, **_kwargs: type("Answer", (), {"stdout": answer})())
    assert trainer.card_celsius() == celsius


def test_training_on_the_card_needs_a_temperature(storage, monkeypatch):
    assert data.main(["tiles", "--pages", "1", "--val-pages", "1", "--empty-pages", "0", "--tiles-per-page", "1", "--workers", "1",
                      "--output", "storage/training/tiles", "--write"]) == 0
    weights = storage / "start.pt"
    weights.write_bytes(b"weights")
    monkeypatch.setattr(trainer, "card_celsius", lambda: None)
    with pytest.raises(SystemExit):
        trainer.main(["--dataset", "storage/training/tiles", "--output", "storage/training/run", "--weights", str(weights), "--train"])
    assert not (storage / "run").exists()

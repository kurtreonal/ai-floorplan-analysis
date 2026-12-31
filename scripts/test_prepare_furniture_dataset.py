import json
import sys
import time
from pathlib import Path
from types import SimpleNamespace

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


@pytest.mark.parametrize(("answer", "celsius"), [("46.20, 16.95, 27, 1365, 840\n", 46.2), ("71, 150.1, 99, 1800, 4200\n", 71.0), ("[N/A], 16.95, 27, 1365, 840\n", None), ("", None)])
def test_the_state_of_the_card_is_read_in_every_form_or_reported_as_unknown(monkeypatch, answer, celsius):
    monkeypatch.setattr(trainer.subprocess, "run", lambda *_args, **_kwargs: type("Answer", (), {"stdout": answer})())
    state = trainer.card_state()
    assert (state is None) if celsius is None else (state["celsius"] == celsius and state["memory_mb"] in (840, 4200))


def tiny_tiles(storage):
    assert data.main(["tiles", "--pages", "1", "--val-pages", "1", "--empty-pages", "0", "--tiles-per-page", "1", "--workers", "1",
                      "--output", "storage/training/tiles", "--write"]) == 0
    weights = storage / "start.pt"
    weights.write_bytes(b"weights")
    return ["--dataset", "storage/training/tiles", "--output", "storage/training/run", "--weights", str(weights), "--train"]


def test_training_on_the_card_needs_a_temperature(storage, monkeypatch):
    command = tiny_tiles(storage)
    monkeypatch.setattr(trainer, "card_state", lambda: None)
    with pytest.raises(SystemExit):
        trainer.main(command)
    assert not (storage / "run").exists()


def test_sensor_lines_are_on_the_disk_at_once_and_heat_or_a_blind_card_ends_the_block(tmp_path, monkeypatch):
    states = iter([{"celsius": 60.0, "watts": 90.0, "load": 50.0, "mhz": 1500.0, "memory_mb": 900.0}] * 2 + [None] * 500)
    monkeypatch.setattr(trainer, "card_state", lambda: next(states))
    path = tmp_path / "sensors.csv"
    with trainer.Sensors(path, every=0.01) as sensors:
        for _ in range(500):
            if sensors.unread >= 6:
                break
            time.sleep(0.01)
        lines = path.read_text(encoding="utf-8").splitlines()               # read while the file is still being written
        assert lines[0].split(",") == list(sensors.FIELDS) and len(lines) >= 8
        assert lines[1].split(",")[1:4] == ["starting", "60.0", "90.0"] and lines[-1].split(",")[2] == ""
        with pytest.raises(trainer.BlockDone, match="no temperature"):
            sensors.check(75)
    assert (sensors.hottest, sensors.most_watts) == (60.0, 90.0)
    sensors.unread, sensors.celsius = 0, 75.0
    sensors.check(75)
    sensors.celsius = 75.1
    with pytest.raises(trainer.BlockDone, match="heat"):
        sensors.check(75)


def test_a_damaged_checkpoint_is_replaced_by_the_copy_kept_before_the_block(tmp_path):
    folder = tmp_path / "train" / "weights"
    folder.mkdir(parents=True)
    whole = lambda path: path.read_bytes().startswith(b"whole")
    (folder / "last.pt").write_bytes(b"whole 11")
    assert trainer.whole_checkpoint(tmp_path, whole).read_bytes() == b"whole 11"
    (folder / "last.pt").write_bytes(b"who")
    (tmp_path / "before-this-block.pt").write_bytes(b"whole 9")
    assert trainer.whole_checkpoint(tmp_path, whole).read_bytes() == b"whole 9"
    assert (tmp_path / "damaged-last.pt").read_bytes() == b"who"
    (folder / "last.pt").write_bytes(b"")
    (tmp_path / "before-this-block.pt").write_bytes(b"")
    with pytest.raises(ValueError, match="No checkpoint"):
        trainer.whole_checkpoint(tmp_path, whole)
    assert not trainer.opens(folder / "last.pt")


def test_an_epoch_that_is_in_the_table_twice_counts_once(tmp_path):
    table = tmp_path / "results.csv"
    assert trainer.epochs_in(table) == 0
    table.write_text("epoch,loss\n1,0.9\n2,0.8\n2,0.8\n3,0.7\n", encoding="utf-8")
    assert trainer.epochs_in(table) == 3


class StandInModel:
    """Trains nothing: it walks through epochs and batches on a clock of its own, and calls the same events."""

    clock = [0.0]
    batch_seconds, batches, heat_at = 1.0, 60, None
    seen = []

    def __init__(self, source):
        self.source, self.names, self.events = source, dict(enumerate(CLASSES if source.endswith("last.pt") else ["outlet"])), {}

    def load(self, weights):
        self.seen.append(("load", self.source, Path(weights).name))
        return self

    def add_callback(self, event, action):
        self.events[event] = action

    def train(self, **settings):
        self.seen.append(("train", self.source, settings))
        folder = self.folder / "train"
        (folder / "weights").mkdir(parents=True, exist_ok=True)
        table = folder / "results.csv"
        done = trainer.epochs_in(table)
        if not done:
            table.write_text("epoch,loss\n", encoding="utf-8")
        state = SimpleNamespace(epochs=settings.get("epochs", 6), batch_size=settings["batch"], epoch=done)
        for state.epoch in range(done, state.epochs):
            self.events["on_train_epoch_start"](state)
            for number in range(self.batches):
                self.events["on_train_batch_start"](state)
                self.clock[0] += self.batch_seconds
                if self.heat_at == (state.epoch, number):
                    self.sensors[0].celsius = 80.0
                self.events["on_train_batch_end"](state)
            with table.open("a", encoding="utf-8") as stream:
                stream.write(f"{state.epoch + 1},0.5\n")
            for name in ("last.pt", "best.pt"):
                (folder / "weights" / name).write_bytes(b"whole")
            self.events["on_model_save"](state)


@pytest.fixture
def stand_in(storage, monkeypatch):
    import torch
    import ultralytics

    command = tiny_tiles(storage)
    StandInModel.clock[0], StandInModel.seen, StandInModel.heat_at, StandInModel.folder, StandInModel.sensors = 0.0, [], None, storage / "run", []
    rested = []

    def sleep(seconds):
        rested.append(seconds)
        StandInModel.clock[0] += seconds

    class QuietSensors(trainer.Sensors):
        def __init__(self, path, every=5.0):
            super().__init__(path, every)
            StandInModel.sensors[:] = [self]

        def __enter__(self):
            return self

        def __exit__(self, *_details):
            return None

    monkeypatch.setattr(trainer, "time", SimpleNamespace(monotonic=lambda: StandInModel.clock[0], sleep=sleep))
    monkeypatch.setattr(trainer, "Sensors", QuietSensors)
    monkeypatch.setattr(trainer, "card_state", lambda: {"celsius": 50.0, "watts": 20.0, "load": 0.0, "mhz": 300.0, "memory_mb": 500.0})
    monkeypatch.setattr(trainer, "whole_checkpoint", lambda output: output / "train" / "weights" / "last.pt")
    monkeypatch.setattr(ultralytics, "YOLO", StandInModel)
    for name, value in (("synchronize", None), ("reset_peak_memory_stats", None), ("max_memory_allocated", 5)):
        monkeypatch.setattr(torch.cuda, name, lambda value=value: value)
    return command, rested, lambda: json.loads((storage / "run" / "run-manifest.json").read_text(encoding="utf-8"))


def test_a_block_ends_before_its_time_is_over_and_the_card_rests_half_of_it(stand_in):
    command, rested, manifest = stand_in
    assert trainer.main([*command, "--epochs", "6", "--minutes", "10"]) == 0          # one epoch: 60 batches of 1 s and as much rest
    block = manifest()["blocks"][-1]
    assert block["ended_by"] == "time" and block["epochs_done"] == 5 and block["minutes"] <= 10 and not manifest()["finished"]
    assert sum(rested) == pytest.approx(5 * 60)
    assert StandInModel.seen[0][0] == "load"                                          # other classes: only the shared layers are taken over
    assert trainer.main([*command, "--resume", "--minutes", "10"]) == 0
    done = manifest()
    assert done["finished"] and [row["ended_by"] for row in done["blocks"]] == ["time", "end of training"] and set(done["weights_sha256"]) == {"best.pt", "last.pt"}
    assert StandInModel.seen[-1][2] == {"resume": True, "workers": 0, "batch": 8}
    with pytest.raises(SystemExit):
        trainer.main([*command, "--resume"])


def test_a_hot_card_ends_the_block_in_the_middle_of_an_epoch(stand_in):
    command, _rested, manifest = stand_in
    StandInModel.heat_at = (1, 7)
    assert trainer.main([*command, "--epochs", "6"]) == 0
    block = manifest()["blocks"][-1]
    assert block["ended_by"] == "heat" and block["epochs_done"] == 1 and not manifest()["finished"]


def test_a_block_that_the_pc_cut_off_stays_visible(stand_in, monkeypatch):
    command, _rested, manifest = stand_in
    monkeypatch.setattr(StandInModel, "train", lambda self, **_settings: (_ for _ in ()).throw(KeyboardInterrupt))
    with pytest.raises(KeyboardInterrupt):
        trainer.main([*command, "--epochs", "6"])
    assert manifest()["blocks"][-1]["ended_by"] == "cut off"

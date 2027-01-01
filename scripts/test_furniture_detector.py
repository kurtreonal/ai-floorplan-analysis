import hashlib
import json
import math
import sys
from pathlib import Path
from types import SimpleNamespace

import cv2
import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))

import furniture_detector as tools  # noqa: E402
import score_furniture_detector as scoring  # noqa: E402
from furniture_detector import Find  # noqa: E402
from furniture_shapes import CLASSES  # noqa: E402

TOOL_IDS = {"bed_single", "bed_double", "bed_double_deck", "wardrobe", "night_table", "chest_of_drawers", "dressing_table", "sofa", "sofa_corner",
            "armchair", "coffee_table", "side_table", "tv_bench", "bookshelf", "dining_set_4", "dining_set_6", "dining_set_round", "chair",
            "kitchen_counter", "kitchen_sink", "stove", "fridge", "toilet", "wash_basin", "shower", "bathtub", "desk_with_chair", "meeting_table",
            "filing_cabinet", "washing_machine", "laundry_sink", "rug", "plant"}


def test_every_class_and_every_piece_of_the_tool_is_accounted_for():
    assert set(tools.SHARED_IDS) == set(CLASSES)
    direct = {name for name in tools.SHARED_IDS.values() if name}
    by_rule = {"coffee_table", "side_table", "dining_set_4", "dining_set_6", "dining_set_round", "desk_with_chair", "meeting_table", "wardrobe", "filing_cabinet"}
    assert direct | by_rule | set(tools.NOT_SUGGESTED) == TOOL_IDS
    assert not (direct | by_rule) & set(tools.NOT_SUGGESTED)


def test_tiles_cover_the_page_and_end_at_its_edge():
    assert tools.positions(500) == [0] and tools.positions(640) == [0]
    for length in (641, 1000, 1025, 3000):
        starts = tools.positions(length)
        assert starts[0] == 0 and starts[-1] == length - tools.TILE
        assert all(after - before <= tools.STRIDE for before, after in zip(starts, starts[1:], strict=False))
    with pytest.raises(ValueError, match="tiles"):
        tools.tiles_of(20_000, 20_000)


def test_a_whole_view_wins_over_a_cut_one_and_names_do_not_double():
    whole = Find("bed_double", 0.7, (100, 100, 220, 260))
    cut = Find("bed_double", 0.95, (100, 100, 220, 190), cut=("bottom",))
    other_name = Find("sofa", 0.6, (102, 100, 220, 258))
    neighbour = Find("chair", 0.8, (222, 100, 260, 140))
    assert tools.join_views([cut, other_name, whole, neighbour]) == [whole, neighbour]


def test_two_halves_of_a_long_table_become_one():
    left = Find("table", 0.9, (100, 100, 640, 180), cut=("right",))
    right = Find("table", 0.8, (384, 102, 900, 181), cut=("left",))
    joined = tools.join_views([left, right])
    assert len(joined) == 1 and joined[0].box == (100, 100, 900, 181) and joined[0].cut == () and joined[0].score == 0.8
    apart = Find("table", 0.8, (384, 300, 900, 380), cut=("left",))
    assert len(tools.join_views([left, apart])) == 2


@pytest.mark.parametrize(("back", "front", "angle"), [((50, 0), (50, 100), 0.0), ((100, 50), (0, 50), 90.0), ((50, 100), (50, 0), 180.0), ((0, 50), (100, 50), 270.0)])
def test_direction_is_measured_from_the_back_to_the_front(back, front, angle):
    assert tools.facing(Find("sofa", 0.9, (0, 0, 100, 100), back, front)) == angle


def test_direction_is_left_open_when_the_points_say_nothing():
    assert tools.facing(Find("sofa", 0.9, (0, 0, 100, 100))) is None
    assert tools.facing(Find("sofa", 0.9, (0, 0, 100, 100), (50, 50), (52, 51))) is None
    assert tools.straight(7.0) == 0.0 and tools.straight(355.0) == 0.0 and tools.straight(30.0) == 30.0 and tools.straight(None) is None


def test_the_size_of_a_turned_piece_is_found_inside_its_box():
    width, depth, angle = 200.0, 90.0, 30.0
    c, s = math.cos(math.radians(angle)), math.sin(math.radians(angle))
    w, h = width * c + depth * s, width * s + depth * c
    middle = (300.0, 300.0)
    forward = (-s * depth / 2, c * depth / 2)
    find = Find("sofa", 0.9, (300 - w / 2, 300 - h / 2, 300 + w / 2, 300 + h / 2), (middle[0] - forward[0], middle[1] - forward[1]),
                (middle[0] + forward[0], middle[1] + forward[1]))
    assert tools.true_size(find) == pytest.approx((width, depth), abs=0.5)
    assert tools.true_size(Find("table", 0.9, (0, 0, 80, 200))) == (200, 80)


def test_the_scale_comes_from_the_usual_sizes_of_the_finds():
    chair = tools.USUAL_LONG_SIDE["chair"] * 60
    finds = [Find("chair", 0.9, (index * 100, 0, index * 100 + chair, chair)) for index in range(5)]
    finds.append(Find("toilet", 0.5, (0, 300, 300, 600)))                       # one odd find does not move it
    assert tools.usual_scale(finds) == pytest.approx(60)
    assert tools.usual_scale([Find("table", 0.9, (0, 0, 100, 100))]) is None


def test_suggestions_put_tables_and_chairs_together():
    ppm = 100.0
    table = Find("table", 0.9, (300, 300, 480, 390))
    chairs = [Find("chair", 0.8, (320 + dx, 250 if up else 392, 365 + dx, 298 if up else 440)) for dx in (0, 80) for up in (True, False)]
    lone = Find("chair", 0.7, (900, 900, 945, 945))
    bed, robe = Find("bed_double", 0.9, (0, 0, 160, 200), (80, 0), (80, 200)), Find("storage", 0.8, (300, 0, 480, 60), (390, 0), (390, 60))
    pieces = tools.suggest([table, *chairs, lone, bed, robe], ppm)
    assert sorted(row["piece"] for row in pieces) == ["bed_double", "chair", "dining_set_4", "wardrobe"]
    group = next(row for row in pieces if row["piece"] == "dining_set_4")
    assert group["chairs"] == 4 and group["box"] == (300, 250, 480, 440) and group["score"] == 0.8
    assert next(row for row in pieces if row["piece"] == "bed_double")["angle"] == 0.0
    counts = {1: "desk_with_chair", 6: "dining_set_6", 7: "meeting_table"}
    for count, name in counts.items():
        row = [Find("chair", 0.8, (300 + index * 25, 392, 322 + index * 25, 430)) for index in range(count)]
        assert [piece["piece"] for piece in tools.suggest([table, *row], ppm)] == [name]
    assert tools.suggest([robe], ppm)[0]["piece"] == "filing_cabinet"
    sofa = Find("sofa", 0.9, (300, 400, 500, 490), (400, 490), (400, 400))
    assert {piece["piece"] for piece in tools.suggest([table, sofa], ppm)} == {"coffee_table", "sofa"}
    assert tools.suggest([Find("table_round", 0.9, (0, 0, 60, 60))], ppm)[0]["piece"] == "side_table"


def label(name, box, back=None, front=None):
    return {"name": name, "style": "plain", "box": list(box), "back": back, "front": front}


def test_scoring_pairs_each_label_once_and_counts_the_rest():
    labels = [label("chair", (0, 0, 40, 40), [20, 0], [20, 40]), label("toilet", (100, 0, 140, 70), [120, 0], [120, 70]), label("sofa", (200, 0, 380, 90))]
    finds = [Find("chair", 0.9, (1, 1, 41, 41), (21, 1), (21, 41)), Find("chair", 0.8, (0, 0, 39, 39)), Find("toilet", 0.7, (100, 0, 140, 70), (120, 70), (120, 0)),
             Find("bed_double", 0.6, (200, 0, 380, 95))]
    result = scoring.summarize([(labels, finds)])
    assert result["all"]["right"] == 2 and result["all"]["finds"] == 4 and result["all"]["labels"] == 3
    assert result["classes"]["chair"]["precision"] == 0.5 and result["classes"]["sofa"]["recall"] == 0.0
    assert result["wrong_name"] == {"sofa as bed_double": 1}
    assert result["direction"]["within_45_degrees"] == 0.5                      # the toilet faces the wrong way


def piece(names, box, sure=True, **more):
    return {"names": names.split("|"), "sure": sure, "box": list(box), **more}


def test_finds_on_a_real_page_are_judged_by_what_a_person_read_there():
    page = {"tag": "a", "pieces": [piece("chair", (0, 0, 40, 40)), piece("armchair|chair", (100, 0, 180, 80)), piece("table", (200, 0, 300, 60)),
                                   piece("storage|table", (400, 0, 460, 200), sure=False), piece("wash_basin", (0, 300, 200, 360), loose=True)],
            "unread": [[0, 500, 100, 600]], "only": [[0, 0, 1000, 700]]}
    finds = [Find("chair", 0.95, (2, 2, 42, 42)), Find("chair", 0.9, (6, 6, 34, 34)),              # the second one is on the same chair
             Find("chair", 0.85, (110, 10, 170, 70)), Find("bed_single", 0.8, (200, 0, 300, 62)),  # either name is fine; a table is no bed
             Find("table", 0.75, (400, 0, 460, 190)), Find("sofa", 0.7, (400, 0, 460, 190)),       # the reader was not sure, but it is no sofa
             Find("wash_basin", 0.65, (80, 305, 140, 355)), Find("toilet", 0.6, (20, 520, 60, 580)),
             Find("plant", 0.55, (600, 600, 640, 640)), Find("plant", 0.5, (2000, 100, 2040, 140))]
    verdicts, found = scoring.judge_page(page, finds)
    assert [(verdict, why) for _find, verdict, why in verdicts] == [
        ("right", ""), ("wrong", "twice"), ("right", ""), ("wrong", "is table"), ("skip", "the reader was not sure"), ("wrong", "nothing there"),
        ("right", ""), ("skip", "could not be read"), ("wrong", "nothing there"), ("skip", "outside the judged areas")]
    assert set(found) == {0, 1, 4} and found[1].score == 0.85
    assert set(scoring.judge_page(page, finds, strict=True)[1]) == {0, 1}                             # the basin only lies inside its counter


def test_real_pages_are_summed_and_pages_without_furniture_kept_apart():
    full = {"pieces": [piece("chair", (0, 0, 40, 40)), piece("chair", (100, 0, 140, 40)), piece("toilet", (200, 0, 240, 70)), piece("table", (300, 0, 400, 60), sure=False)]}
    empty = {"pieces": []}
    row = scoring.summarize_real([(full, [Find("chair", 0.9, (0, 0, 40, 40)), Find("table", 0.9, (300, 0, 400, 60)), Find("stove", 0.8, (200, 0, 240, 70))]),
                                  (empty, [Find("shower", 0.9, (0, 0, 80, 80))])])
    assert (row["finds_that_are_right"]["part"], row["finds_that_are_right"]["of"]) == (1, 3)      # the unsure table counts nowhere
    assert (row["pieces_found"]["part"], row["pieces_found"]["of"]) == (1, 3) and row["finds_not_counted"] == 1
    assert row["mean_of_pages"] == {"finds_that_are_right": 0.25, "pieces_found": 0.3333}
    assert row["pages_without_furniture"] == 1 and row["false_finds_on_them"] == 1
    assert row["classes"]["toilet"]["pieces_found"]["share"] == 0.0 and row["mistakes"]["stove: is toilet"] == 1


def test_the_back_of_a_real_piece_is_compared_with_the_side_that_the_reader_saw():
    page = {"pieces": [piece("chair", (0, 0, 40, 40), back="N"), piece("chair", (100, 0, 140, 40), back="E"), piece("chair", (200, 0, 240, 40), back="E"),
                       piece("toilet", (300, 0, 340, 70), back="S"), piece("chair", (400, 0, 440, 40)), piece("table", (500, 0, 600, 60), back="N")]}
    finds = [Find("chair", 0.9, (0, 0, 40, 40), (22, 2), (20, 38)), Find("chair", 0.9, (100, 0, 140, 40), (138, 20), (102, 20)),
             Find("chair", 0.9, (200, 0, 240, 40), (202, 20), (238, 20)), Find("toilet", 0.9, (300, 0, 340, 70)),      # the wrong way, and no answer
             Find("chair", 0.9, (400, 0, 440, 40), (420, 2), (420, 38)), Find("table", 0.9, (500, 0, 600, 60))]        # no back to compare with
    turned = scoring.summarize_real([(page, finds)])["direction_within_45_degrees"]
    assert (turned["part"], turned["of"]) == (2, 4)


def reading_file(folder, pages, **more):
    path = folder / "reading.json"
    path.write_text(json.dumps({"kind": scoring.READING_KIND, "read_by": "someone", "date": "today", "pages": pages, **more}), encoding="utf-8")
    return path


def test_a_reading_needs_a_reader_known_names_and_judged_places(tmp_path):
    page = {"tag": "a", "group": "g", "pieces": [piece("chair", (0, 0, 40, 40))]}
    assert scoring.load_reading(reading_file(tmp_path, [page]))["pages"] == [page]
    with pytest.raises(ValueError, match="read_by"):
        scoring.load_reading(reading_file(tmp_path, [page], read_by=""))
    with pytest.raises(ValueError, match="unknown name"):
        scoring.load_reading(reading_file(tmp_path, [{**page, "pieces": [piece("piano", (0, 0, 40, 40))]}]))
    with pytest.raises(ValueError, match="N, E, S or W"):
        scoring.load_reading(reading_file(tmp_path, [{**page, "pieces": [piece("chair", (0, 0, 40, 40), back="top")]}]))
    with pytest.raises(ValueError, match="outside the judged areas"):
        scoring.load_reading(reading_file(tmp_path, [{**page, "only": [[100, 100, 200, 200]]}]))
    with pytest.raises(ValueError, match="Not a reading"):
        scoring.load_reading(reading_file(tmp_path, [page], kind="something else"))


def test_pages_that_are_kept_apart_never_choose_the_threshold(tmp_path):
    (tmp_path / "manifest.json").write_text(json.dumps({"kind": scoring.TEST_KIND, "frozen": True}), encoding="utf-8")
    with pytest.raises(ValueError, match="frozen test"):
        scoring.score_pages(SimpleNamespace(pages=tmp_path, sweep=[0.3]))
    with pytest.raises(ValueError, match="kept apart"):
        scoring.score_real(SimpleNamespace(reading=reading_file(tmp_path, [], kept_apart=True), sweep=[0.3]))


def test_a_real_page_goes_from_its_file_to_the_report_and_the_pictures(tmp_path, monkeypatch):
    image, truth = coloured_page(60.0)
    source = tmp_path / "page.png"
    source.write_bytes(cv2.imencode(".png", image)[1].tobytes())
    page = {"tag": "one", "group": "own", "path": str(source), "sha256": hashlib.sha256(source.read_bytes()).hexdigest(), "pixels_per_meter": 60.0,
            "pieces": [piece(name, box) for name, box in truth] + [piece("toilet", (5, 5, 40, 40))]}
    path = reading_file(tmp_path, [page])
    monkeypatch.setattr(scoring, "ROOT", tmp_path)
    stand_in = reader()
    monkeypatch.setattr(tools, "FurnitureDetector", lambda *_args, **_settings: stand_in)
    common = ["real", "--weights", "w.pt", "--reading", str(path), "--threshold", "0.5"]
    assert scoring.main([*common, "--output", "storage/training/a", "--pictures", "--sweep", "0.4", "0.95"]) == 0
    folder = tmp_path / "storage" / "training" / "a"
    report = json.loads((folder / "report.json").read_text(encoding="utf-8"))
    group = report["groups"]["own"]
    assert group["finds_that_are_right"]["share"] == 1.0 and group["pieces_found"]["part"] == 14 and group["pieces_found"]["of"] == 15
    assert group["sweep"]["0.95"]["pieces_found"] == 0.0 and report["read_by"] == "someone" and "not labels" in report["warning"]
    assert str(source) not in json.dumps(report) and (folder / "one-00.jpg").is_file()
    source.write_bytes(b"other")
    with pytest.raises(ValueError, match="changed since it was read"):
        scoring.main([*common, "--output", "storage/training/b"])


def test_a_long_test_can_run_group_by_group():
    rows = [{"group": "a", "n": 1}, {"group": "b", "n": 2}, {"group": "a", "n": 3}]
    assert scoring.chosen_groups(rows, None) == rows and [row["n"] for row in scoring.chosen_groups(rows, ["a"])] == [1, 3]
    with pytest.raises(ValueError, match="No such group of pages: c"):
        scoring.chosen_groups(rows, ["b", "c"])


def test_results_stay_in_private_storage(tmp_path, monkeypatch):
    monkeypatch.setattr(scoring, "ROOT", tmp_path)
    (tmp_path / "storage" / "training" / "old").mkdir(parents=True)
    assert scoring.private_folder(Path("storage/training/new")) == tmp_path / "storage" / "training" / "new"
    for wrong in ("docs/pictures", "storage/training/old"):
        with pytest.raises(ValueError, match=r"private|replace"):
            scoring.private_folder(Path(wrong))


def test_changed_test_labels_are_refused(tmp_path):
    folder = tmp_path / "pages"
    folder.mkdir()
    (folder / "pages.json").write_text("[]", encoding="utf-8")
    (folder / "manifest.json").write_text(json.dumps({"kind": scoring.TEST_KIND, "frozen": False, "pages_json_sha256": "0" * 64}), encoding="utf-8")
    with pytest.raises(ValueError, match="changed after they were frozen"):
        scoring.score_pages(type("Args", (), {"pages": folder})())


class StandInModel:
    """Finds plain coloured rectangles: red is a chair, blue a bed. It is only sure of itself near its usual scale."""

    def __init__(self, picky=False):
        self.picky, self.tiles = picky, 0

    def predict(self, tiles, *, conf, **_settings):
        answers = []
        for tile in tiles:
            assert tile.shape == (tools.TILE, tools.TILE, 3)
            self.tiles += 1
            boxes, scores, names, points = [], [], [], []
            for name, colour in (("chair", (0, 0, 255)), ("bed_double", (255, 0, 0))):
                mask = (np.abs(tile.astype(int) - colour).max(axis=2) < 60).astype(np.uint8)
                for x, y, w, h, _area in cv2.connectedComponentsWithStats(mask)[2][1:]:
                    if min(w, h) < 4:
                        continue
                    usual = tools.USUAL_LONG_SIDE[name] * tools.MODEL_PIXELS_PER_METER
                    score = 0.95 * math.exp(-(math.log(max(w, h) / usual) / 0.6) ** 2) if self.picky else 0.9
                    if score >= conf:
                        boxes.append((x, y, x + w, y + h))
                        scores.append(score)
                        names.append(CLASSES.index(name))
                        points.append(((x + w / 2, y, 0.99), (x + w / 2, y + h, 0.99)))
            rows = SimpleNamespace(xyxy=np.array(boxes, dtype=float).reshape(-1, 4), conf=np.array(scores), cls=np.array(names))
            ends = np.array(points, dtype=float).reshape(-1, 2, 3)
            wrap = lambda value: SimpleNamespace(cpu=lambda: SimpleNamespace(numpy=lambda: value))
            answers.append(SimpleNamespace(boxes=wrap(rows), keypoints=SimpleNamespace(data=wrap(ends))))
        return answers


def reader(looks=1, **settings):
    detector = tools.FurnitureDetector.__new__(tools.FurnitureDetector)
    detector.model, detector.device, detector.batch, detector.sha256 = StandInModel(**settings), "cpu", 4, "0" * 64
    detector.looks, detector.rest, detector.rested = tools.FurnitureDetector.LOOKS[:looks], 0.0, 0.0
    return detector


def coloured_page(pixels_per_meter, width=16.0, height=11.0):
    """Twelve chairs and two beds at known places, also across the edges of the tiles."""
    page = np.full((round(height * pixels_per_meter), round(width * pixels_per_meter), 3), 255, dtype=np.uint8)
    truth = []
    places = [("chair", 0.8 + 1.25 * index, 1.5 + 0.7 * (index % 5), 0.52, 0.52) for index in range(12)]
    for name, x, y, w, d in [*places, ("bed_double", 6.9, 6.8, 1.6, 2.0), ("bed_double", 13.0, 7.5, 1.6, 2.0)]:
        box = tuple(round(value * pixels_per_meter) for value in (x, y, x + w, y + d))
        page[box[1]:box[3], box[0]:box[2]] = (0, 0, 255) if name == "chair" else (255, 0, 0)
        truth.append((name, box))
    return page, truth


@pytest.mark.parametrize("pixels_per_meter", [45.0, 80.0, 190.0])
def test_finds_come_back_in_page_pixels_once_each_at_any_scale(pixels_per_meter):
    page, truth = coloured_page(pixels_per_meter)
    finds, details = reader().find(page, pixels_per_meter=pixels_per_meter)
    assert details["scale_given"] and details["tiles"] > 1 and len(finds) == len(truth)
    for name, box in truth:
        near = [row for row in finds if row.name == name and np.abs(np.array(row.box) - box).max() <= max(2.0, 0.05 * pixels_per_meter)]
        assert len(near) == 1 and tools.facing(near[0]) == 0.0


@pytest.mark.parametrize("pixels_per_meter", [40.0, 110.0, 240.0])
def test_the_scale_of_a_page_is_found_from_the_pieces_on_it(pixels_per_meter):
    page, truth = coloured_page(pixels_per_meter)
    finds, details = reader(picky=True).find(page)
    assert not details["scale_given"] and details["pixels_per_meter"] == pytest.approx(pixels_per_meter, rel=0.12)
    assert sorted(row.name for row in finds) == sorted(name for name, _box in truth)


def test_a_few_large_pieces_tell_the_scale_better_than_many_small_signs(monkeypatch):
    detector, page = reader(), np.full((820, 1155, 3), 255, dtype=np.uint8)
    side = lambda name, size, place: Find(name, 0.9, (place * 60.0, 0.0, place * 60.0 + size, size))
    pieces = [side("bed_double", 164, 0), side("bed_single", 164, 3), side("sofa", 150, 6), *(side("chair", 43, 9 + index) for index in range(4))]      # 82 pixels per metre
    signs = [side("chair", 15, index) for index in range(14)]                                     # would be 29 pixels per metre
    monkeypatch.setattr(detector, "views", lambda _image, factor, **_settings: pieces if factor < 1.5 else signs if factor > 2.5 else [])
    assert sum(row.score for row in signs) > sum(row.score for row in pieces)
    assert detector.find_scale(page) == pytest.approx(82, rel=0.05)


def test_a_scale_that_would_ask_for_too_many_tiles_is_not_believed(monkeypatch):
    detector, page = reader(), np.full((3000, 3000, 3), 255, dtype=np.uint8)
    dots = [Find("chair", 0.9, (index * 20.0, 0.0, index * 20.0 + 5, 5.0)) for index in range(9)]          # about 10 pixels per metre
    monkeypatch.setattr(detector, "views", lambda _image, _factor, **_settings: dots)
    assert tools.usual_scale(dots) < 10 and tools.too_fine(page, tools.usual_scale(dots)) and not tools.too_fine(page, 40.0)
    assert detector.find_scale(page) is None


def test_a_page_without_furniture_gives_no_scale_and_no_finds():
    finds, details = reader(picky=True).find(np.full((900, 1200, 3), 255, dtype=np.uint8))
    assert finds == [] and details["pixels_per_meter"] is None


def test_the_rest_of_the_pc_is_not_counted_as_reading_time(monkeypatch):
    clock = [0.0]
    def step(seconds):
        clock[0] += seconds
    detector = reader()
    detector.rest = 2.0
    work = detector.model.predict
    detector.model.predict = lambda tiles, **settings: (step(1.0), work(tiles, **settings))[1]
    monkeypatch.setattr(tools, "time", SimpleNamespace(perf_counter=lambda: clock[0], sleep=step))
    _finds, details = detector.find(coloured_page(80.0)[0], pixels_per_meter=80.0)
    assert details["seconds"] == -(-details["tiles"] // detector.batch) and clock[0] == 3 * details["seconds"]


def test_missing_or_other_weights_are_refused(tmp_path):
    with pytest.raises(FileNotFoundError, match="not on this PC"):
        tools.FurnitureDetector(tmp_path / "none.pt")
    (tmp_path / "other.pt").write_bytes(b"other")
    with pytest.raises(ValueError, match="not the furniture weights"):
        tools.FurnitureDetector(tmp_path / "other.pt", expected_sha256="0" * 64)


def test_more_looks_give_the_same_places_as_one():
    page, truth = coloured_page(80.0)
    one, _details = reader().find(page, pixels_per_meter=80.0)
    four, details = reader(looks=4).find(page, pixels_per_meter=80.0)
    assert len(one) == len(four) == len(truth) and details["tiles"] % 4 == 0
    for before, after in zip(one, four, strict=True):
        assert before.name == after.name and before.box == pytest.approx(after.box, abs=1.5) and after.score == pytest.approx(0.9)


@pytest.mark.parametrize("look", ["plain", "quarter", "mirrored", "half"])
def test_a_find_on_a_turned_page_is_put_back(look):
    find = Find("sofa", 0.9, (30.0, 10.0, 110.0, 60.0), (70.0, 10.0), (70.0, 60.0))
    width, height = 400, 300
    there = {"plain": lambda x, y: (x, y), "quarter": lambda x, y: (height - y, x), "mirrored": lambda x, y: (width - x, y), "half": lambda x, y: (width - x, height - y)}[look]
    (ax, ay), (bx, by) = there(30, 10), there(110, 60)
    turned = Find("sofa", 0.9, (min(ax, bx), min(ay, by), max(ax, bx), max(ay, by)), there(70, 10), there(70, 60))
    assert tools.turn_back(turned, look, width, height) == find


def test_a_find_that_only_one_look_saw_loses_score():
    chair, ghost = Find("chair", 0.8, (0, 0, 40, 40), (20, 0), (20, 40)), Find("plant", 0.7, (200, 0, 240, 40))
    joined = tools.agree([[chair, ghost], [Find("chair", 0.6, (2, 0, 42, 40), (22, 0), (22, 40))]])
    assert [(row.name, round(row.score, 3)) for row in joined] == [("chair", 0.7), ("plant", 0.35)]
    assert joined[0].box[0] == pytest.approx(2 * 0.6 / 1.4)

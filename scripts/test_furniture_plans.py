import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))

import furniture_plans as plans  # noqa: E402
import furniture_shapes as shapes  # noqa: E402

ALL_STYLES = [(name, style) for name in shapes.CLASSES for style in shapes.STYLES[name] + shapes.KEPT_APART_STYLES[name]]


@pytest.mark.parametrize(("name", "style"), ALL_STYLES)
def test_every_style_draws_a_piece_of_the_size_it_reports(name, style):
    for seed in range(3):
        drawing, w, d = shapes.draw(name, style, np.random.default_rng(seed))
        points = shapes.visible_points(drawing)
        assert np.isfinite(points).all()
        # The box of the strokes is the box of the piece: nothing sticks out and nothing is much smaller.
        assert np.abs(points[:, 0]).max() <= w / 2 + 0.02 and np.abs(points[:, 1]).max() <= d / 2 + 0.02
        assert np.ptp(points[:, 0]) >= 0.8 * w and np.ptp(points[:, 1]) >= 0.8 * d


def test_styles_kept_for_the_test_are_never_training_styles():
    assert set(shapes.STYLES) == set(shapes.KEPT_APART_STYLES) == set(shapes.CLASSES)
    for name in shapes.CLASSES:
        assert shapes.KEPT_APART_STYLES[name] and not set(shapes.STYLES[name]) & set(shapes.KEPT_APART_STYLES[name])


def test_unknown_names_are_refused():
    rng = np.random.default_rng(1)
    with pytest.raises(ValueError, match="unknown class"):
        shapes.draw("piano", "plain", rng)
    with pytest.raises(ValueError, match="unknown style"):
        shapes.draw("sofa", "tank_egg", rng)
    with pytest.raises(ValueError, match="unknown page kind"):
        plans.make_page(1, kind="fax")


def test_a_chair_under_a_table_only_counts_its_visible_part():
    drawing, _w, d = shapes.draw("chair", "square", np.random.default_rng(2))
    assert shapes.visible_points(drawing, cut_front=0.0)[:, 1].max() == 0.0
    assert shapes.visible_points(drawing)[:, 1].max() == pytest.approx(d / 2)


@pytest.mark.parametrize("seed", range(6))
def test_the_same_seed_draws_the_same_page_and_labels_fit_it(seed):
    first, again = plans.make_page(seed), plans.make_page(seed)
    assert np.array_equal(first.image, again.image) and first.labels == again.labels
    height, width = first.image.shape[:2]
    for row in first.labels:
        x0, y0, x1, y1 = row["box"]
        assert 0 <= x0 < x1 <= width and 0 <= y0 < y1 <= height
        assert row["name"] in shapes.CLASSES and row["style"] in shapes.STYLES[row["name"]]
        assert (row["back"] is None) == (row["front"] is None) == (not shapes.has_direction(row["name"], row["style"]))


def test_labels_sit_on_the_drawn_lines():
    page = plans.make_page(4, kind="clean", home=True)
    gray = page.image.min(axis=2)
    paper = np.median(gray)
    for row in page.labels:
        x0, y0, x1, y1 = (int(round(value)) for value in row["box"])
        for strip in (gray[max(0, y0 - 2):y0 + 3, x0:x1], gray[y1 - 3:y1 + 2, x0:x1], gray[y0:y1, max(0, x0 - 2):x0 + 3], gray[y0:y1, x1 - 3:x1 + 2]):
            assert strip.size and strip.min() < paper - 25, row      # every side of the box touches ink


def test_kept_apart_pages_use_only_kept_apart_styles():
    styles = {(row["name"], row["style"]) for seed in range(8) for row in plans.make_page(seed, kept_apart=True).labels}
    assert len(styles) > 10
    assert all(style in shapes.KEPT_APART_STYLES[name] for name, style in styles)


def test_pages_without_furniture_have_no_labels():
    for seed in range(4):
        assert plans.make_page(seed, furnished=False).labels == []


@pytest.mark.parametrize("home", [True, False])
def test_furniture_stands_inside_rooms_and_off_the_doors(home):
    building = plans.make_building(np.random.default_rng(11), home=home)
    labelled = [piece for piece in building.pieces if piece.name]
    assert labelled
    for piece in labelled:
        x0, y0, x1, y1 = piece.bounds()
        assert x0 > -0.3 and y0 > -0.3 and x1 < building.w + 0.3 and y1 < building.h + 0.3
        centre = ((x0 + x1) / 2, (y0 + y1) / 2)
        assert any(room.x0 - 0.1 <= centre[0] <= room.x1 + 0.1 and room.y0 - 0.1 <= centre[1] <= room.y1 + 0.1 for room in building.rooms)


def test_chairs_face_their_table_and_the_table_is_drawn_over_them():
    building = plans.Building(np.random.default_rng(3))
    *chairs, table = building.table_set(5.0, 5.0, 4, angle=0.0, tuck=0.2, ends=False)
    assert table.name == "table" and len(chairs) == 4
    for chair in chairs:
        front = plans.move(chair.matrix(), [(0, chair.d / 2)])[0]
        back = plans.move(chair.matrix(), [(0, -chair.d / 2)])[0]
        assert np.hypot(*(front - (5.0, 5.0))) < np.hypot(*(back - (5.0, 5.0)))
        assert chair.cut_front == pytest.approx(chair.d / 2 - 0.2)


def test_a_piece_against_a_wall_has_its_back_on_that_wall():
    building = plans.Building(np.random.default_rng(5))
    room = plans.Room(1.0, 2.0, 5.0, 6.0)
    for side, axis, value in (("north", 1, 2.0), ("south", 1, 6.0), ("west", 0, 1.0), ("east", 0, 5.0)):
        piece = building.stand(room, building.piece("sofa"), side, 0.5, 0.0)
        back = plans.move(piece.matrix(), [(0, -piece.d / 2)])[0]
        assert back[axis] == pytest.approx(value)

"""Doors and windows the scan suggests, on made-up drawings."""
import math

import cv2
import numpy as np
import pytest

from app.ai.floor_plan_interpretation.candidate import CandidateCollection, PixelPoint, SourcePlane, WallCandidate
from app.ai.floor_plan_interpretation.openings import MAXIMUM_WALLS, find_openings, with_openings
from tests.test_automatic_wiring import example

THICK = 12


def turned(points, angle):
    a = math.radians(angle)
    return [(500 + (x - 500) * math.cos(a) - (y - 400) * math.sin(a), 400 + (x - 500) * math.sin(a) + (y - 400) * math.cos(a)) for x, y in points]


class Drawing:
    """A filled wall at y = 400 from x = 100 to 900, turned by `angle` around the middle."""
    def __init__(self, angle=0):
        self.image, self.angle, self.walls = np.full((800, 1000, 3), 255, np.uint8), angle, []

    def line(self, a, b, width=1):
        a, b = turned([a, b], self.angle)
        cv2.line(self.image, tuple(np.rint(a).astype(int)), tuple(np.rint(b).astype(int)), (0, 0, 0), width, cv2.LINE_AA)

    def wall(self, x0, x1):
        points = turned([(x0, 400 - THICK / 2), (x1, 400 - THICK / 2), (x1, 400 + THICK / 2), (x0, 400 + THICK / 2)], self.angle)
        cv2.fillPoly(self.image, [np.rint(points).astype(np.int32)], (0, 0, 0))
        self.walls.append((f'wall-{len(self.walls) + 1:04d}', *turned([(x0, 400), (x1, 400)], self.angle), float(THICK)))

    def door(self, hinge, shut, side, dashed=False, sweep=90):
        """`side`: 1 opens down, -1 opens up."""
        r, way = abs(shut - hinge), 1 if shut > hinge else -1
        at = lambda turn: (hinge + way * r * math.cos(math.radians(turn)), 400 + side * r * math.sin(math.radians(turn)))
        self.line((hinge, 400), at(sweep), 2)
        for turn in range(0, sweep, 3):
            if not dashed or turn // 3 % 3 < 2: self.line(at(turn), at(turn + 3))

    def window(self, x0, x1):
        for y in (400 - THICK / 2 + 1, 400 + THICK / 2 - 1): self.line((x0, y), (x1, y))

    def find(self, **more):
        return find_openings(self.image, self.walls, **more)


def with_gap(angle=0):
    drawing = Drawing(angle); drawing.wall(100, 400); drawing.wall(470, 900)
    return drawing


@pytest.mark.parametrize('angle', [0, 90, 27])
@pytest.mark.parametrize(('hinge', 'shut', 'side', 'swing'), [(400, 470, 1, 'start_right'), (400, 470, -1, 'start_left'), (470, 400, 1, 'end_right'), (470, 400, -1, 'end_left')])
def test_finds_a_door_with_its_place_and_the_way_it_opens(angle, hinge, shut, side, swing):
    drawing = with_gap(angle); drawing.door(hinge, shut, side)
    [door] = drawing.find()
    assert (door['kind'], door['swing']) == ('door', swing)
    ends = turned([(400, 400), (470, 400)], angle)
    assert max(math.dist(a, b) for a, b in zip((door['start'], door['end']), ends)) < 7


def test_finds_a_dashed_swing_a_leaf_that_is_half_open_and_a_door_with_a_threshold():
    for change in (dict(dashed=True), dict(sweep=70)):
        drawing = with_gap(); drawing.door(400, 470, 1, **change)
        assert [item['kind'] for item in drawing.find()] == ['door']
    drawing = with_gap(); drawing.door(400, 470, 1); drawing.window(400, 470)
    assert [item['kind'] for item in drawing.find()] == ['door']


@pytest.mark.parametrize('angle', [0, 27])
def test_finds_a_window_in_a_filled_wall(angle):
    drawing = with_gap(angle); drawing.window(400, 470)
    [window] = drawing.find()
    assert (window['kind'], window['swing']) == ('window', None)
    assert abs(window['width'] - 70) < 5


def test_asks_when_a_hollow_piece_of_wall_has_only_part_of_a_swing():
    drawing = with_gap(); drawing.window(400, 470); drawing.door(400, 470, 1)
    cv2.rectangle(drawing.image, (394, 420), (412, 480), (255, 255, 255), -1)  # the leaf is worn off
    assert [item['kind'] for item in drawing.find()] == ['unknown']


def test_a_gap_a_circle_a_grid_and_a_closed_wall_are_no_openings():
    assert with_gap().find() == []
    circle = with_gap(); cv2.circle(circle.image, (400, 400), 70, (0, 0, 0), 1); circle.line((400, 400), (400, 470), 2)
    assert circle.find() == []
    grid = with_gap(); grid.door(400, 470, 1)
    for x in range(300, 600, 14): grid.line((x, 410), (x, 600))
    assert grid.find() == []
    closed = Drawing(); closed.wall(100, 900); closed.door(400, 470, 1)
    assert closed.find() == []


def test_leaves_out_what_lies_in_a_symbol_and_drawings_with_too_many_wall_lines():
    drawing = with_gap(); drawing.window(400, 470)
    assert drawing.find(blocked=[(390, 380, 90, 40)]) == []
    drawing.walls += [(f'wall-{n:04d}', (100, 600), (300, 600), 8.) for n in range(10, 10 + MAXIMUM_WALLS)]
    assert drawing.find() == []


def test_only_adds_suggestions_to_the_payload():
    drawing = with_gap(); drawing.door(400, 470, 1)
    _, payload = example()
    refs = payload.walls.items[0].evidence_refs if payload.walls.items else (f'region:{payload.regions[0].id}',)
    payload = payload.model_copy(update={'source_plane': SourcePlane(width_pixels=1000, height_pixels=800), 'walls': CandidateCollection(state='completed', items=tuple(
        WallCandidate(id=wid, start=PixelPoint(x=a[0], y=a[1]), end=PixelPoint(x=b[0], y=b[1]), estimated_thickness_pixels=t, evidence_refs=refs, ambiguity='ambiguous') for wid, a, b, t in drawing.walls))})
    before, pixels = payload.model_dump_json(), drawing.image.copy()
    result = with_openings(payload, drawing.image)
    [door] = result.openings.items
    assert (door.id, door.opening_type, door.swing, door.ambiguity) == ('opening-0001', 'door', 'start_right', 'ambiguous')
    assert door.wall_ref in {'wall-0001', 'wall-0002'}
    assert result.model_copy(update={'openings': payload.openings}).model_dump() == payload.model_dump()
    assert payload.model_dump_json() == before and (drawing.image == pixels).all()
    assert with_openings(result, drawing.image) is result

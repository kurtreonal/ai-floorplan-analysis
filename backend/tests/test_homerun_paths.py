"""The order in which ways from a homerun to its panel are compared, on plans drawn by hand."""
import random
from time import perf_counter

import pytest

from app.routing.graph import RoutingError
from app.routing.homerun_paths import MAXIMUM_LINES, HomerunPaths, _thin


def box(left, top, right, bottom, half=2):
    corners = [(left, top), (right, top), (right, bottom), (left, bottom)]
    return [(a, b, half) for a, b in zip(corners, [*corners[1:], corners[0]])]


def length(way):
    return sum(abs(a[0] - b[0]) + abs(a[1] - b[1]) for a, b in zip(way, way[1:]))


def square(way):
    return all((a[0] == b[0]) != (a[1] == b[1]) for a, b in zip(way, way[1:]))


def find(start, panel, walls=(), bounds=(0, 0, 1000, 1000), **options):
    return HomerunPaths(panel, bounds, walls, marks=[start], **options).find(start)


def test_an_open_plan_gives_the_shortest_way_with_one_bend_and_exact_ends():
    way, crossed = find((100.25, 200.5), (800.125, 700.75))
    assert way[0] == (100.25, 200.5) and way[-1] == (800.125, 700.75)
    assert len(way) == 3 and square(way) and crossed == 0
    assert length(way) == pytest.approx(699.875 + 500.25)
    assert find((100, 300), (800, 300))[0] == [(100, 300), (800, 300)]


def test_staying_inside_the_building_comes_before_length():
    # A U-shaped building, open at the top. Straight across the gap is 500, inside it is 1300.
    outline = [(100, 100), (300, 100), (300, 700), (700, 700), (700, 100), (900, 100), (900, 900), (100, 900)]
    walls = [(a, b, 2) for a, b in zip(outline, [*outline[1:], outline[0]])]
    way, _ = find((250, 300), (750, 300), walls, rooms=[outline])
    assert length(way) == pytest.approx(500, abs=1)  # The yard has walls on three sides.
    # An L: the corner that is cut out has walls on two sides only, so it is outside.
    outline = [(100, 100), (400, 100), (400, 600), (900, 600), (900, 900), (100, 900)]
    walls = [(a, b, 2) for a, b in zip(outline, [*outline[1:], outline[0]])]
    way, crossed = find((350, 200), (800, 650), walls)
    assert length(way) == pytest.approx(900) and crossed == 0
    assert way[1] == (350, 650), 'the other corner, at (800, 200), is outside'


def test_a_mark_outside_enters_the_building_at_once():
    walls = box(100, 100, 900, 900)
    way, _ = find((800, 940), (150, 700), walls)
    outside = [p for p in way if p[1] > 903]
    assert outside == [(800, 940)] and length(way) == pytest.approx(650 + 240)


def test_a_door_gap_in_an_outer_wall_does_not_put_a_strip_of_the_building_outside():
    walls = [w for w in box(100, 100, 900, 900) if w[0] != (900, 900)]
    walls += [((900, 900), (600, 900), 2), ((400, 900), (100, 900), 2)]
    way, crossed = find((200, 500), (800, 500), walls)
    assert way == [(200, 500), (800, 500)] and crossed == 0


def test_a_wall_is_passed_over_and_does_not_make_the_way_longer():
    wall = ((500, 0), (500, 1000), 3)
    way, crossed = find((100, 100), (900, 400), [wall])
    assert length(way) == pytest.approx(1100) and crossed == 1


def test_equal_ways_take_the_one_with_fewer_walls_then_fewer_bends():
    # Only the way along the bottom misses the wall.
    way, crossed = find((100, 800), (900, 100), [((500, 0), (500, 600), 3)])
    assert way == [(100, 800), (900, 800), (900, 100)] and crossed == 0
    # Both corners have a wall in the way, and a step between them has none.
    walls = [((300, 0), (300, 500), 3), ((600, 500), (600, 1000), 3)]
    way, crossed = find((100, 100), (900, 900), walls)
    assert crossed == 1 and length(way) == pytest.approx(1600)
    walls = [((300, 0), (300, 400), 3), ((600, 600), (600, 1000), 3)]
    way, crossed = find((100, 100), (900, 900), walls)
    assert crossed == 0 and length(way) == pytest.approx(1600) and len(way) == 4


def test_a_second_homerun_follows_the_first_when_that_adds_no_length():
    panel = (900, 900)
    paths = HomerunPaths(panel, (0, 0, 1000, 1000), [], marks=[(300, 700), (100, 200)])
    first, _ = paths.find((300, 700))
    second, _ = paths.find((100, 200))
    assert length(second) == pytest.approx(1500)
    ends = [first[-2], first[-1]]
    assert second[-2:] == ends or second[-2][0] == panel[0] == first[-2][0] or second[-2][1] == panel[1] == first[-2][1]
    shared = lambda way: {(x, y) for a, b in zip(way, way[1:]) for x in range(int(min(a[0], b[0])), int(max(a[0], b[0])) + 1)
                          for y in range(int(min(a[1], b[1])), int(max(a[1], b[1])) + 1)}
    assert shared(first) <= shared(second), 'all of the first path is used again'
    # A path that would be longer is not followed.
    beside = HomerunPaths((900, 500), (0, 0, 1000, 1000), [], marks=[(100, 500)], shared=[[(100, 100), (900, 100), (900, 500)]])
    assert beside.find((100, 500))[0] == [(100, 500), (900, 500)]


def test_the_wall_a_device_hangs_on_is_no_crossing_but_the_same_wall_elsewhere_is():
    wall = ((500, 0), (500, 1000), 3)
    assert find((490, 500), (900, 500), [wall], reach=(12, 40))[1] == 0
    assert find((100, 500), (530, 500), [wall], reach=(12, 40))[1] == 0
    assert find((490, 500), (900, 500), [wall])[1] == 1
    # The exception is for the mark that hangs there, not for the next one.
    paths = HomerunPaths((900, 500), (0, 0, 1000, 1000), [wall], marks=[(490, 500), (100, 500)], reach=(12, 40))
    assert [paths.find(start)[1] for start in ((490, 500), (100, 500))] == [0, 1]


def test_points_outside_the_plan_or_on_the_panel_have_no_way():
    for start, panel in (((5, 5), (5, 5)), ((-1, 5), (50, 50)), ((5, 5), (50, 2000))):
        with pytest.raises(RoutingError, match='NO_ROUTE'):
            find(start, panel)


def test_many_lines_are_thinned_and_keep_their_spread():
    lines = _thin(range(0, 100_000, 7))
    assert len(lines) <= MAXIMUM_LINES and lines[0] == 0 and lines[-1] > 95_000
    assert _thin([5, 1, 3]) == [1, 3, 5]


def test_twenty_homeruns_among_130_walls_are_fast_and_always_the_same():
    chance = random.Random(7)
    walls = [*box(50, 50, 2950, 1950, 4)]
    while len(walls) < 130:
        x, y, reach = chance.uniform(60, 2900), chance.uniform(60, 1900), chance.uniform(60, 500)
        end = (min(x + reach, 2940), y) if chance.random() < .5 else (x, min(y + reach, 1940))
        walls.append(((x, y), end, 4))
    marks = [(chance.uniform(70, 2900), chance.uniform(70, 1900)) for _ in range(20)]

    def routes():
        paths = HomerunPaths((2800, 100), (0, 0, 3000, 2000), walls, marks=marks)
        return [paths.find(mark) for mark in marks]
    began = perf_counter()
    ways = routes()
    took = perf_counter() - began
    assert routes() == ways
    for mark, (way, _) in zip(marks, ways):
        assert square(way) and length(way) == pytest.approx(abs(mark[0] - 2800) + abs(mark[1] - 100))
    assert took < 5, f'it took {took:.2f} s'  # The goal is 1 s. The rest is room for a computer that slows down.

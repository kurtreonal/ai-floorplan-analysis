"""The best way from a homerun mark to its panel, along the ceiling or under the floor.

Such a run may pass above or below a wall, as in the main router (`graph.py`), so
a wall never blocks it. Ways are compared in this order, and a later point only
decides between ways that are equal in all earlier ones:

1. least length outside the building
2. shortest length
3. most length on the path of another homerun to the same panel
4. fewest walls crossed
5. fewest bends

These are drawing choices, not electrical rules, and nothing here is a quantity.
"""
from bisect import bisect_left, bisect_right
from heapq import heappop, heappush
import math

import numpy as np

from app.routing.graph import RoutingError

# Lengths are whole thousandths of a pixel, so that equal ways really compare as equal.
UNIT = 1000
# One number holds all five costs, the most important in the highest bits. A plan side is at
# most some 10^7 units and a path has some hundred steps, so no part can reach the next one.
OUTSIDE, LENGTH, ALONE, WALL, BEND = 1 << 112, 1 << 72, 1 << 32, 1 << 16, 1
# Lines taken from walls and rooms, for each direction. More make the search slow and hardly shorter.
MAXIMUM_LINES = 60


def _whole(value):
    return round(value * UNIT)


def _thin(lines, most=MAXIMUM_LINES):
    """At most ``most`` of the lines: close neighbours go first."""
    lines = sorted(lines)
    if len(lines) <= most:
        return lines
    gap = (lines[-1] - lines[0]) / (most * 8)
    while True:
        kept = lines[:1]
        for line in lines[1:]:
            if line - kept[-1] >= gap:
                kept.append(line)
        if len(kept) <= most:
            return kept
        gap *= 1.25


class HomerunPaths:
    """The ways to one panel inside one plan region. Each found way can be shared by the next.

    ``walls`` are (start, end, half thickness), ``rooms`` are lists of corners, and ``marks``
    are the points that ways will start from. ``reach`` is how far a device symbol may be
    drawn off its own wall, for the mark and for the panel: leaving that wall is no crossing.
    """

    def __init__(self, panel, bounds, walls, *, rooms=(), marks=(), shared=(), reach=(0, 0)):
        self.panel, self.bounds, self.reach = panel, bounds, reach
        self.walls = np.array([(*a, *b, half) for a, b, half in walls if a != b], float).reshape(-1, 5)
        left, top, right, bottom = bounds
        fixed = [p for p in (panel, *marks, *(p for way in shared for p in way)) if self._within(p)]
        ax, ay, bx, by, half = self.walls.T
        self.x, self._exact_x = self._axis(left, right, [p[0] for p in fixed],
            [*(np.minimum(ax, bx) - half - 1), *(np.maximum(ax, bx) + half + 1), *(p[0] for room in rooms for p in room)])
        self.y, self._exact_y = self._axis(top, bottom, [p[1] for p in fixed],
            [*(np.minimum(ay, by) - half - 1), *(np.maximum(ay, by) + half + 1), *(p[1] for room in rooms for p in room)])
        # Without lines on both sides there are no cells, and nothing to be inside of.
        inside = self._inside(rooms) if len(self.x) > 1 and len(self.y) > 1 else None
        # [row][step]: the cost of the piece from line `step` to the next one, along a row or a column.
        self._across, self._crossed_across = self._costs(self.x, self.y, inside, flip=False)
        self._down, self._crossed_down = self._costs(self.y, self.x, None if inside is None else inside.T, flip=True)
        self._taken = (set(), set())
        for way in shared:
            self._take(way)

    def _within(self, point):
        left, top, right, bottom = self.bounds
        return left <= point[0] <= right and top <= point[1] <= bottom

    @staticmethod
    def _axis(low, high, fixed, optional):
        exact = {_whole(value): value for value in reversed(fixed)}
        lines = {_whole(value) for value in optional if low <= value <= high} | {_whole(low), _whole(high)}
        return sorted({*exact, *_thin(lines)}), exact

    def _inside(self, rooms):
        """Which cells between the lines are in the building: in a room, or with a wall on three sides or more.

        Three and not four, so that a door gap in an outer wall does not put the row behind it outside.
        With a panel that is not inside, the outline is not known well enough to steer a way by it.
        """
        x, y = (np.array(axis, float) / UNIT for axis in (self.x, self.y))
        cx, cy = (x[:-1] + x[1:]) / 2, (y[:-1] + y[1:]) / 2
        inside = self._walls_beside(cx, cy, (0, 1, 2, 3)) + self._walls_beside(cy, cx, (1, 0, 3, 2)).T >= 3
        for room in rooms:
            inside |= self._in_room(cx, cy, room)
        column, row = (bisect_left(axis, _whole(value)) for axis, value in ((self.x, self.panel[0]), (self.y, self.panel[1])))
        around = inside[max(0, row - 1):row + 1, max(0, column - 1):column + 1]
        return inside if around.any() else None

    def _walls_beside(self, along, rows, order):
        """How many of the two sides (before and after) of each cell middle have a wall, looking along its row."""
        a, r, b, s = (self.walls[:, i] for i in order)
        found = np.zeros((len(rows), len(along)), int)
        for index, row in enumerate(rows):
            hit = (np.minimum(r, s) <= row) & (row < np.maximum(r, s))
            if hit.any():
                at = a[hit] + (row - r[hit]) / (s[hit] - r[hit]) * (b[hit] - a[hit])
                found[index] = (along > at.min() + 1e-6).astype(int) + (along < at.max() - 1e-6)
        return found

    @staticmethod
    def _in_room(cx, cy, room):
        inside = np.zeros((len(cy), len(cx)), bool)
        for (ax, ay), (bx, by) in zip(room, [*room[1:], room[0]]):
            if ay != by:
                rows = (np.minimum(ay, by) <= cy) & (cy < np.maximum(ay, by))
                inside ^= rows[:, None] & (cx[None, :] < (ax + (cy - ay) / (by - ay) * (bx - ax))[:, None])
        return inside

    def _costs(self, along, rows, inside, *, flip):
        """The length, outside length and wall cost of every piece, and the walls each one crosses."""
        steps = np.diff(np.array(along, dtype=object))
        # A piece runs between two cells. It is inside only when both are.
        if inside is None:
            both = np.ones((len(rows), len(steps)), bool)
        else:
            edge = np.zeros((1, inside.shape[1]), bool)
            both = np.vstack([edge, inside]) & np.vstack([inside, edge])
        costs = [[int(step) * (LENGTH + ALONE) + (0 if both[r, i] else int(step) * OUTSIDE)
                  for i, step in enumerate(steps)] for r in range(len(rows))]
        crossed = {}
        a, r, b, s = (self.walls[:, i] for i in ((1, 0, 3, 2) if flip else (0, 1, 2, 3)))
        half = self.walls[:, 4]
        for index, row in enumerate(rows):
            row /= UNIT
            for wall in np.flatnonzero((np.minimum(r, s) <= row) & (row <= np.maximum(r, s)) & (r != s)):
                at = float(a[wall] + (row - r[wall]) / (s[wall] - r[wall]) * (b[wall] - a[wall]))
                step = bisect_right(along, _whole(at)) - 1
                if not 0 <= step < len(costs[index]):
                    continue
                point = (row, at) if flip else (at, row)
                if math.dist(point, self.panel) <= half[wall] + 3 + self.reach[1]:
                    continue
                crossed.setdefault((index, step), []).append((point, float(half[wall])))
                costs[index][step] += WALL
        return costs, crossed

    def _take(self, way):
        """Mark the pieces of a way, so that the next one may use its path."""
        for (ax, ay), (bx, by) in zip(way, way[1:]):
            for taken, across, along, rows, start, end, row in (
                    (self._taken[0], ay == by, self.x, self.y, ax, bx, ay), (self._taken[1], ax == bx, self.y, self.x, ay, by, ax)):
                index = bisect_left(rows, _whole(row))
                if across and index < len(rows) and rows[index] == _whole(row):
                    low, high = sorted((_whole(start), _whole(end)))
                    taken.update((index, step) for step in range(bisect_left(along, low), bisect_left(along, high)))

    def find(self, start):
        """The best way from ``start`` as points, and how many walls it crosses. The next ways may share it."""
        if not self._within(start) or not self._within(self.panel) or start == self.panel:
            raise RoutingError('NO_ROUTE')
        x, y = self.x, self.y
        column, row = bisect_left(x, _whole(start[0])), bisect_left(y, _whole(start[1]))
        if column == len(x) or row == len(y) or (x[column], y[row]) != (_whole(start[0]), _whole(start[1])):
            raise ValueError('A way starts at one of the marks the paths were made for.')
        goal = bisect_left(x, _whole(self.panel[0])), bisect_left(y, _whole(self.panel[1]))
        if (column, row) == goal:
            raise RoutingError('NO_ROUTE')
        # The mark's own wall is no crossing for this mark only.
        own = [{}, {}]
        for free, crossed in zip(own, (self._crossed_across, self._crossed_down)):
            for piece, walls in crossed.items():
                near = sum(math.dist(point, start) <= half + 3 + self.reach[0] for point, half in walls)
                if near:
                    free[piece] = near * WALL

        def piece(direction, line, step):
            cost = (self._down if direction else self._across)[line][step] - own[direction].get((line, step), 0)
            if (line, step) in self._taken[direction]:
                along = y if direction else x
                cost -= (along[step + 1] - along[step]) * ALONE
            return cost

        def rest(i, j):  # Never more than the real cost, so the first way that arrives is the best.
            return (abs(x[i] - x[goal[0]]) + abs(y[j] - y[goal[1]])) * LENGTH

        begin = (column, row, None)
        costs, before, done = {begin: 0}, {}, set()
        queue = [(rest(column, row), 0, begin)]
        order = 0
        while queue:
            _, _, state = heappop(queue)
            if state in done:
                continue
            done.add(state)
            i, j, heading = state
            if (i, j) == goal:
                break
            moves = []
            if i: moves.append((0, i - 1, j, piece(0, j, i - 1)))
            if i + 1 < len(x): moves.append((0, i + 1, j, piece(0, j, i)))
            if j: moves.append((1, i, j - 1, piece(1, i, j - 1)))
            if j + 1 < len(y): moves.append((1, i, j + 1, piece(1, i, j)))
            for direction, next_i, next_j, cost in moves:
                step = (next_i, next_j, direction)
                total = costs[state] + cost + (BEND if heading not in (None, direction) else 0)
                if step not in done and total < costs.get(step, math.inf):
                    costs[step], before[step] = total, state
                    order += 1
                    heappush(queue, (total + rest(next_i, next_j), order, step))
        nodes = [state]
        while nodes[-1] in before:
            nodes.append(before[nodes[-1]])
        nodes.reverse()
        corners = [nodes[0], *(node for node, after in zip(nodes[1:], nodes[2:]) if node[2] != after[2]), nodes[-1]]
        way = [(self._exact_x.get(x[i], x[i] / UNIT), self._exact_y.get(y[j], y[j] / UNIT)) for i, j, _ in corners]
        way[0], way[-1] = start, self.panel
        self._take(way)
        return way, costs[state] % ALONE // WALL

"""Where devices can go in a room (ticket T6.2). Pure geometry in the pixels of the drawing.

Every number that decides how many devices there are, or how far apart, comes from the caller.
The few fixed values here only say when two lines on a drawing are the same place.
"""
import math

EDGE = 1e-6
SAME_DIRECTION = math.sin(math.radians(8))  # a room outline and its wall may differ a little


def distance(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


def area(polygon):
    return abs(_signed_area(polygon))


def _signed_area(polygon):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(polygon, polygon[1:] + polygon[:1])) / 2


def inside(point, polygon):
    x, y = point
    found = False
    for a, b in zip(polygon, polygon[1:] + polygon[:1]):
        if (a[1] > y) != (b[1] > y) and x < a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]):
            found = not found
    return found


def _spans(polygon, y):
    """The parts of a horizontal line that lie in the room."""
    crossings = sorted(a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1])
                       for a, b in zip(polygon, polygon[1:] + polygon[:1]) if (a[1] > y) != (b[1] > y))
    return [(left, right) for left, right in zip(crossings[::2], crossings[1::2]) if right - left > EDGE]


def _along(spans, at):
    for left, right in spans:
        if at <= right - left:
            return left + at
        at -= right - left
    return spans[-1][1]


def ceiling_points(polygon, count):
    """`count` points spread over the room in even rows."""
    top, bottom = min(p[1] for p in polygon), max(p[1] for p in polygon)
    width, height = area(polygon) / (bottom - top), bottom - top
    # As many rows as make the space between two rows most like the space within one. Two short rows go before a long one.
    rows = min(range(1, count + 1), key=lambda n: (round(abs(math.log((width * n / count) / (height / n))), 6), -n))
    lines = []
    for row in range(rows):
        y = top + height * (row + .5) / rows
        spans = _spans(polygon, y)
        if spans:
            lines.append((y, spans, sum(right - left for left, right in spans)))
    if not lines:
        return []
    total = sum(length for _, _, length in lines)
    shares = [count * length / total for _, _, length in lines]
    numbers = [int(share + 1e-9) for share in shares]
    for index in sorted(range(len(lines)), key=lambda i: (numbers[i] - shares[i], i))[:count - sum(numbers)]:
        numbers[index] += 1
    result = []
    for (y, spans, length), number in zip(lines, numbers):
        if number == 1:  # The middle of the widest part, never the edge between two parts.
            left, right = max(spans, key=lambda span: span[1] - span[0])
            result.append(((left + right) / 2, y))
        else:
            result.extend((_along(spans, length * (at + .5) / number), y) for at in range(number))
    return result


class RoomWalls:
    """The sides of a room that have a wall behind them, without the doorways.

    A place is a number from 0 to `length`: how far along those sides it is, all in one line.
    """

    def __init__(self, polygon, walls, doors, reach):
        self.polygon, self.doors, self.reach = polygon, doors, reach
        turn = 1 if _signed_area(polygon) > 0 else -1
        self.sides, self.pieces, self.length = [], [], 0.0
        for a, b in zip(polygon, polygon[1:] + polygon[:1]):
            size = distance(a, b)
            if size <= EDGE:
                continue
            along = ((b[0] - a[0]) / size, (b[1] - a[1]) / size)
            inward = (-along[1] * turn, along[0] * turn)
            side = (a, along, inward, size)
            self.sides.append(side)
            for start, end, inset in self._free(side, walls):
                self.pieces.append((self.length, side, start, end, inset))
                self.length += end - start

    def _free(self, side, walls):
        a, along, inward, size = side
        covered = []
        for start, end, half in walls:
            wall = distance(start, end)
            if wall <= EDGE or abs((end[0] - start[0]) * along[1] - (end[1] - start[1]) * along[0]) / wall > SAME_DIRECTION:
                continue
            (t0, d0), (t1, d1) = sorted((_local(start, a, along, inward), _local(end, a, along, inward)))
            if abs(d0 + d1) / 2 > half + self.reach or min(t1, size) - max(t0, 0) <= EDGE:
                continue
            # On the room's side of the wall, not in the middle of it.
            covered.append((max(t0, 0), min(t1, size), max((d0 + d1) / 2 + half, 1.0)))
        gaps = []
        for start, end, half in self.doors:
            at = self.door_on(side, start, end, half)
            if at:
                gaps.append(at)
        cuts = sorted({0.0, size, *(t for piece in covered for t in piece[:2]), *(min(max(t, 0), size) for gap in gaps for t in gap)})
        result = []
        for start, end in zip(cuts, cuts[1:]):
            middle = (start + end) / 2
            behind = [inset for low, high, inset in covered if low <= middle <= high]
            if end - start <= EDGE or not behind or any(low <= middle <= high for low, high in gaps):
                continue
            if result and result[-1][1] == start and result[-1][2] == max(behind):
                result[-1] = (result[-1][0], end, max(behind))
            else:
                result.append((start, end, max(behind)))
        return result

    def door_on(self, side, start, end, half=0.0):
        """From where to where a door lies along this side, or nothing."""
        a, along, inward, size = side
        (t0, d0), (t1, d1) = sorted((_local(start, a, along, inward), _local(end, a, along, inward)))
        if t1 - t0 <= EDGE or abs(d1 - d0) / (t1 - t0) > .2 or abs(d0 + d1) / 2 > half + self.reach:
            return None
        return (t0, t1) if 0 <= (t0 + t1) / 2 <= size else None

    def point(self, at):
        """The place on the drawing, just inside the room."""
        for begin, side, start, end, inset in self.pieces:
            if at <= begin + end - start + EDGE:
                return self._place(side, start + min(at - begin, end - start), inset)
        return None

    def _place(self, side, along_side, inset):
        a, along, inward, _ = side
        for depth in (inset, 1.0):
            point = (a[0] + along[0] * along_side + inward[0] * depth, a[1] + along[1] * along_side + inward[1] * depth)
            if inside(point, self.polygon):
                return point
        return None

    def even(self, count):
        """`count` places with the same distance between them."""
        return [self.length * (at + .5) / count for at in range(count)]

    def nearest(self, point):
        """The place closest to a device, and how far the device is from it."""
        best = None
        for begin, (a, along, inward, _), start, end, inset in self.pieces:
            t, depth = _local(point, a, along, inward)
            shut = min(max(t, start), end)
            away = math.hypot(t - shut, max(abs(depth) - inset, 0))
            if best is None or away < best[1]:
                best = (begin + shut - start, away)
        return best

    def spaced(self, taken, most):
        """The places still needed so that no two neighbours are farther apart than `most`.

        The distance follows the walls and leaves the doorways out."""
        if not self.length:
            return []
        if not taken:
            return self.even(max(1, math.ceil(self.length / most - 1e-9)))
        taken, result = sorted(taken), []
        for here, after in zip(taken, taken[1:] + [taken[0] + self.length]):
            parts = max(1, math.ceil((after - here) / most - 1e-9))
            result.extend(((here + (after - here) * part / parts) % self.length) for part in range(1, parts))
        return sorted(result)

    def beside(self, door, away):
        """The place `away` from a door. The side of the handle comes first: the open door covers the other one.

        None: the door is not on this room. False: there is no wall at that distance."""
        start, end, hinge_at_end = door
        found = None
        for side in self.sides:
            at = self.door_on(side, start, end)
            if not at:
                continue
            found = False
            a, along, inward, _ = side
            hinge = _local(end if hinge_at_end else start, a, along, inward)[0]
            for place in sorted((at[0] - away, at[1] + away), key=lambda t: -abs(t - hinge)):
                for _, piece, low, high, inset in self.pieces:
                    if piece is side and low - EDGE <= place <= high + EDGE:
                        point = self._place(side, place, inset)
                        if point:
                            return point
        return found


def _local(point, origin, along, inward):
    x, y = point[0] - origin[0], point[1] - origin[1]
    return x * along[0] + y * along[1], x * inward[0] + y * inward[1]

"""Made-up floor plans with furniture, for training and testing the furniture detector.

``make_page(seed)`` builds one page: rooms with walls, doors and windows; furniture that
stands where it would really stand (beds and toilets against a wall, chairs at tables,
stoves in a counter); then what a real sheet has on top (electrical symbols and wires,
dimensions, room names, grid lines, hatching, a title block, handwriting); then the
marks of a scan or a phone picture (paper colour, folds, shadows, blur, noise, JPEG,
small turns). Homes, offices, classrooms, banks, canteens, dormitories and washrooms
are all in, because VED's sheets are mostly commercial.

The page knows every piece it drew, so its labels are complete and exact. Everything is
drawn by code; no picture, symbol file or dataset is used. The same seed always gives
the same page.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from functools import lru_cache
from importlib.util import find_spec
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

import furniture_shapes as shapes
from furniture_shapes import Drawing, arc

PAPER = (255, 255, 255)
LONGEST_PAGE = 3600          # pixels on the long side, so one page stays small in memory
SIDES = ("north", "east", "south", "west")
SIDE_ANGLE = {"north": 0.0, "east": 90.0, "south": 180.0, "west": 270.0}   # back of a piece against that wall


@dataclass
class Placed:
    """One piece on the plan. ``name`` is a detector class, or None when it is drawn without a label."""
    name: str | None
    style: str
    drawing: Drawing
    w: float
    d: float
    x: float = 0.0
    y: float = 0.0
    angle: float = 0.0
    mirror: bool = False
    cut_front: float | None = None
    code: str = ""               # a short text that the sheet writes on the piece; "|" starts a new line
    code_size: float = 0.0       # metres
    code_turns: bool = False     # it turns with the piece instead of staying level

    def matrix(self):
        c, s = math.cos(math.radians(self.angle)), math.sin(math.radians(self.angle))
        flip = -1.0 if self.mirror else 1.0
        return np.array([[c * flip, -s, self.x], [s * flip, c, self.y]])

    def bounds(self):
        corners = np.array([(sx * self.w / 2, sy * self.d / 2) for sx in (-1, 1) for sy in (-1, 1)])
        points = move(self.matrix(), corners)
        return (*points.min(axis=0), *points.max(axis=0))


@dataclass
class Room:
    x0: float
    y0: float
    x1: float
    y1: float
    kind: str = "empty"
    title: str = ""
    blocked: list = field(default_factory=list)

    @property
    def w(self):
        return self.x1 - self.x0

    @property
    def h(self):
        return self.y1 - self.y0

    @property
    def area(self):
        return self.w * self.h


@dataclass
class Opening:
    kind: str            # door, double, sliding, folding, opening or window
    axis: str            # "h": in a wall along x, "v": in a wall along y
    at: float            # the wall's constant coordinate
    a: float
    b: float
    inward: int = 1      # which way a door swings: +1 or -1 on the other axis
    hinge: int = 0       # 0: at a, 1: at b


# The short codes of furniture lists and layouts: made up, in the usual form.
CODES = {
    "chair": ("GS", "MA", "SH", "MO", "TC", "BM", "CS", "AE", "C1", "C2", "C-3", "CH", "V", "1", "2", "3", "ST", "AO", "TL", "C"),
    "armchair": ("AC", "S1", "L1", "A"), "sofa": ("S3", "SOFA", "S-2", "L2"), "sofa_corner": ("SOFA", "L-1"),
    "table": ("T1", "T-2", "TBL", "DESK", "D1", "1.20", "WS-2", "CT", "0.60", "T"),
    "table_round": ("MEET", "T3", "INFO", "NEW|ACCTS", "LIFE|PLAN", "RT", "CLIENT|CORNER", "VIP"),
    "storage": ("SS", "SC", "OS", "4D", "3D", "2D", "FC", "LC", "CAB", "EL-12", "GC", "JC", "BK", "F1", "SH", "LKR", "S1", "F.C."),
    "bed_single": ("SB", "B1"), "bed_double": ("DB", "B2", "QUEEN"), "fridge": ("REF", "REF.", "FR"), "kitchen_sink": ("KS", "SINK", "KS"),
    "stove": ("GAS", "RANGE"), "washing_machine": ("WM", "W/M"), "toilet": ("WC",), "wash_basin": ("LAV", "WB"),
}


def move(matrix, points):
    points = np.asarray(points, dtype=np.float64)
    return points @ matrix[:, :2].T + matrix[:, 2]


def join(outer, inner):
    """The affine that applies ``inner`` first, then ``outer``."""
    return np.concatenate([outer[:, :2] @ inner[:, :2], (outer[:, :2] @ inner[:, 2:]) + outer[:, 2:]], axis=1)


def slanted(x0, y0, x1, y1, step):
    """Lines under 45 degrees that fill a rectangle."""
    lines = []
    for value in np.arange(x0 + y0, x1 + y1, step * math.sqrt(2)):
        a = (value - y0, y0) if value - y0 <= x1 else (x1, value - x1)
        b = (value - y1, y1) if value - y1 >= x0 else (x0, value - x0)
        lines.append((a, b))
    return lines


def overlaps(a, b, gap=0.0):
    return a[0] < b[2] + gap and b[0] < a[2] + gap and a[1] < b[3] + gap and b[1] < a[3] + gap


# ---------------------------------------------------------------- the building


class Building:
    """Rooms, walls, openings and furniture of one floor, in metres from its top-left corner."""

    def __init__(self, rng, *, kept_apart=False, furnished=True):
        self.rng = rng
        self.furnished = furnished
        self.kept_apart = kept_apart
        self.rooms, self.lines, self.openings = [], [], []
        self.pieces, self.columns = [], []
        self.w = self.h = 0.0
        self.outer = self.u(0.15, 0.32)
        self.inner = min(self.outer, self.u(0.09, 0.2))
        source = shapes.KEPT_APART_STYLES if kept_apart else shapes.STYLES
        # A real sheet repeats the same few blocks, so each page picks its own.
        self.page_styles = {name: [str(value) for value in rng.permutation(list(options))[: int(rng.integers(1, 4))]]
                            for name, options in source.items()}

    def u(self, low, high):
        return float(self.rng.uniform(low, high))

    def chance(self, share):
        return bool(self.rng.random() < share)

    def pick(self, options):
        return options[int(self.rng.integers(len(options)))]

    # pieces

    def piece(self, name, size=None, style=None):
        style = style or self.pick(self.page_styles[name])
        drawing, w, d = shapes.draw(name, style, self.rng, size)
        return Placed(name, style, drawing, w, d, mirror=self.chance(0.5))

    def extra(self, name, size=None):
        drawing, w, d = shapes.draw_unlabelled(name, self.rng, size)
        return Placed(None, name, drawing, w, d)

    @staticmethod
    def again(piece):
        """The same block once more, as a drawing program repeats it."""
        return Placed(piece.name, piece.style, piece.drawing, piece.w, piece.d, mirror=piece.mirror)

    def free(self, room, box, gap=0.02):
        inside = box[0] >= room.x0 - 0.02 and box[1] >= room.y0 - 0.02 and box[2] <= room.x1 + 0.02 and box[3] <= room.y1 + 0.02
        return inside and not any(overlaps(box, other, gap) for other in room.blocked)

    def add(self, room, pieces, gap=0.02, check=True):
        """Put pieces down together, or none of them when one does not fit."""
        pieces = pieces if isinstance(pieces, list) else [pieces]
        boxes = [piece.bounds() for piece in pieces]
        if check and not all(self.free(room, box, gap) for box in boxes):
            return False
        room.blocked.extend(boxes)
        self.pieces.extend(pieces)
        return True

    def stand(self, room, piece, side, share=None, off=0.0):
        """Turn a piece so its back is on ``side`` of the room, ``share`` (0 to 1) along that wall."""
        piece.angle = SIDE_ANGLE[side]
        length = room.w if side in ("north", "south") else room.h
        share = self.u(0, 1) if share is None else share
        along = piece.w / 2 + share * max(0.0, length - piece.w)
        if side == "north":
            piece.x, piece.y = room.x0 + along, room.y0 + piece.d / 2 + off
        elif side == "south":
            piece.x, piece.y = room.x0 + along, room.y1 - piece.d / 2 - off
        elif side == "west":
            piece.x, piece.y = room.x0 + piece.d / 2 + off, room.y0 + along
        else:
            piece.x, piece.y = room.x1 - piece.d / 2 - off, room.y0 + along
        return piece

    def on_wall(self, room, piece, *, sides=SIDES, shares=(0.0, 1.0, 0.5, None, None), off=None, gap=0.02):
        """Try the walls in random order until the piece fits. Returns the side, or None."""
        off = self.u(0, 0.06) if off is None else off
        for side in self.rng.permutation(list(sides)):
            for share in self.rng.permutation(np.array(shares, dtype=object)):
                if self.add(room, self.stand(room, piece, str(side), share, off), gap):
                    return str(side)
        return None

    def cabinets(self, room, width, depth, **where):
        """Cabinets on a wall: one long piece, or a row of units when the style draws single units."""
        style = self.pick(self.page_styles["storage"])
        count = max(1, round(width / self.u(0.6, 1.2))) if style in shapes.ONE_UNIT_STYLES else 1
        unit = self.piece("storage", (width / count, depth), style)
        run = Placed(None, "run", unit.drawing, width, depth)
        side = self.on_wall(room, run, **where)
        if side is None:
            return None
        self.pieces.pop()                      # the run only kept the space
        turn = math.radians(run.angle)
        for index in range(count):
            along = (index + 0.5) * unit.w - width / 2
            piece = self.again(unit)
            piece.x, piece.y, piece.angle = run.x + math.cos(turn) * along, run.y + math.sin(turn) * along, run.angle
            self.pieces.append(piece)
        return side

    def ledge(self, room):
        """A narrow worktop on a wall with a row of stools or small chairs, as in many pantries."""
        stool = self.piece("chair") if self.kept_apart else self.piece("chair", (self.u(0.33, 0.46),) * 2, self.pick(["circle_back", "circle_back", "stool", "pads"]))
        count, pitch, deep = int(self.rng.integers(3, 9)), stool.w + self.u(0.03, 0.3), self.u(0.3, 0.6)
        under = self.u(-0.05, 0.6) * stool.d
        run = Placed(None, "run", stool.drawing, count * pitch + 0.05, deep + stool.d - under)
        if self.on_wall(room, run, off=0.0) is None:
            return
        self.pieces.pop()
        turn = math.radians(run.angle)
        front, across = np.array([-math.sin(turn), math.cos(turn)]), np.array([math.cos(turn), math.sin(turn)])
        for index in range(count):
            seat = self.again(stool)
            seat.x, seat.y = np.array([run.x, run.y]) + across * ((index + 0.5) * pitch - count * pitch / 2) + front * (run.d - stool.d) / 2
            seat.angle = run.angle + 180
            seat.cut_front = stool.d / 2 - under if under > 0.03 else None
            self.pieces.append(seat)
        top = self.extra("counter", (run.w, deep))
        top.x, top.y = np.array([run.x, run.y]) - front * (run.d - deep) / 2
        top.angle = run.angle
        self.pieces.append(top)

    def put_codes(self):
        """Some sheets write a short code on their furniture, the same few codes over the whole page."""
        used = {name: [self.pick(options) for _ in range(int(self.rng.integers(1, 5)))] for name, options in CODES.items() if self.chance(0.65)}
        size, turns = self.u(0.1, 0.22), self.chance(0.35)
        for piece in self.pieces:
            if piece.name not in used or self.chance(0.08) or any(row["kind"] == "text" for row in piece.drawing.strokes):
                continue
            piece.code, piece.code_turns = self.pick(used[piece.name]), turns
            lines = piece.code.split("|")
            wide = piece.w if turns or abs(math.sin(math.radians(piece.angle))) < 0.5 else piece.d
            piece.code_size = min(size, 0.5 * min(piece.w, piece.d) / len(lines), 1.05 * wide / max(len(line) for line in lines))

    def in_free_space(self, room, make, tries=12, gap=0.05):
        for _ in range(tries):
            pieces = make(self.u(room.x0, room.x1), self.u(room.y0, room.y1))
            if self.add(room, pieces, gap):
                return True
        return False

    def table_set(self, cx, cy, count, *, angle=0.0, table=None, chair=None, ends=None, tuck=None):
        """A table with ``count`` chairs that face it. Chairs may be pushed under the table top."""
        chair = chair or self.piece("chair")
        if table is None:
            seats = max(1, math.ceil(count / 2))
            table = self.piece("table", (max(0.7, seats * self.u(0.58, 0.8) + self.u(0, 0.25)), self.u(0.7, 1.15)))
        tuck = self.u(-0.12, chair.d * 0.6) if tuck is None else tuck
        spots = []
        if table.name == "table_round":
            start = self.u(0, 360) if self.chance(0.3) else self.pick([0, 45, 90])
            radius = table.w / 2 - tuck + chair.d / 2
            for index in range(count):
                turn = start + index * 360 / count
                a = math.radians(turn)
                # The chair's back points away from the table.
                spots.append((radius * math.cos(a), radius * math.sin(a), turn + 90))
        else:
            ends = (count >= 6 and self.chance(0.6) or count % 2 == 1) if ends is None else ends
            at_ends = min(2, count) if ends and count % 2 == 0 else count % 2
            along = count - at_ends
            top, low = math.ceil(along / 2), along // 2
            for total, sign, turn in ((top, -1, 0.0), (low, 1, 180.0)):
                for index in range(total):
                    x = -table.w / 2 + table.w * (index + 0.5) / total
                    spots.append((x, sign * (table.d / 2 - tuck + chair.d / 2), turn))
            for index in range(at_ends):
                sign = -1 if index == 0 else 1
                spots.append((sign * (table.w / 2 - tuck + chair.d / 2), 0.0, 270.0 if sign < 0 else 90.0))
        c, s = math.cos(math.radians(angle)), math.sin(math.radians(angle))
        result = []
        for x, y, turn in spots:
            seat = self.again(chair)
            seat.x, seat.y = cx + c * x - s * y, cy + s * x + c * y
            seat.angle = angle + turn + (self.rng.normal(0, 4) if self.chance(0.15) else 0.0)
            if tuck > 0.03:
                seat.cut_front = chair.d / 2 - tuck
            result.append(seat)
        table.x, table.y, table.angle = cx, cy, angle
        return [*result, table]          # the table is drawn last and covers what is under it

    # rooms and walls

    def divide(self, rect, low, high, smallest):
        """Cut a rectangle into rooms of about ``low`` to ``high`` square metres."""
        todo, rooms = [rect], []
        while todo:
            x0, y0, x1, y1 = todo.pop()
            w, h = x1 - x0, y1 - y0
            along_x = w > h if self.chance(0.88) else w <= h
            if max(w, h) > 2.2 * min(w, h):
                along_x = w > h
            length = w if along_x else h
            if w * h <= self.u(low, high) or length < 2 * smallest:
                rooms.append((x0, y0, x1, y1))
                continue
            cut = round(min(max(length * self.u(0.28, 0.72), smallest), length - smallest), 2)
            if along_x:
                self.lines.append((x0 + cut, y0, x0 + cut, y1))
                todo += [(x0, y0, x0 + cut, y1), (x0 + cut, y0, x1, y1)]
            else:
                self.lines.append((x0, y0 + cut, x1, y0 + cut))
                todo += [(x0, y0, x1, y0 + cut), (x0, y0 + cut, x1, y1)]
        return rooms

    def close_rooms(self, rects):
        half = self.inner / 2
        for x0, y0, x1, y1 in rects:
            edge = [half if value > 1e-6 else self.outer for value in (x0, y0)]
            far = [half if value < limit - 1e-6 else self.outer for value, limit in ((x1, self.w), (y1, self.h))]
            self.rooms.append(Room(x0 + edge[0], y0 + edge[1], x1 - far[0], y1 - far[1]))

    def wall_line(self, room, side):
        """(axis, constant coordinate, start, end, is it an outside wall) of one side of a room."""
        half = self.inner / 2
        if side == "north":
            outside = room.y0 <= self.outer + 1e-6
            return "h", self.outer / 2 if outside else room.y0 - half, room.x0, room.x1, outside
        if side == "south":
            outside = room.y1 >= self.h - self.outer - 1e-6
            return "h", self.h - self.outer / 2 if outside else room.y1 + half, room.x0, room.x1, outside
        if side == "west":
            outside = room.x0 <= self.outer + 1e-6
            return "v", self.outer / 2 if outside else room.x0 - half, room.y0, room.y1, outside
        outside = room.x1 >= self.w - self.outer - 1e-6
        return "v", self.w - self.outer / 2 if outside else room.x1 + half, room.y0, room.y1, outside

    def crossing(self, axis, at, a, b):
        """True when another wall meets this one between a and b."""
        for x0, y0, x1, y1 in self.lines:
            if axis == "h" and x0 == x1 and a - 0.1 < x0 < b + 0.1 and min(abs(y0 - at), abs(y1 - at)) < 0.3:
                return True
            if axis == "v" and y0 == y1 and a - 0.1 < y0 < b + 0.1 and min(abs(x0 - at), abs(x1 - at)) < 0.3:
                return True
        return False

    def taken(self, axis, at, a, b):
        return any(row.axis == axis and abs(row.at - at) < 0.3 and a < row.b + 0.1 and row.a < b + 0.1 for row in self.openings)

    def door(self, room, width=None, outside=False, kind=None):
        width = width or self.u(0.68, 1.0)
        kind = kind or ("double" if width > 1.25 else self.pick(["door"] * 14 + ["sliding", "folding", "opening"]))
        for _ in range(24):
            side = self.pick(SIDES)
            axis, at, start, end, is_outside = self.wall_line(room, side)
            if is_outside != outside or end - start < width + 0.25:
                continue
            near = self.chance(0.6)
            a = start + (self.u(0.06, 0.2) if near else self.u(0.1, end - start - width - 0.1))
            if near and self.chance(0.5):
                a = end - width - (a - start)
            b = a + width
            if a < start + 0.02 or b > end - 0.02 or self.crossing(axis, at, a, b) or self.taken(axis, at, a, b):
                continue
            into = {"north": 1, "south": -1, "west": 1, "east": -1}[side]
            if self.chance(0.12):
                into = -into
            row = Opening(kind, axis, at, a, b, into, int(self.rng.integers(2)))
            self.openings.append(row)
            deep = width if kind == "door" else width / 2 if kind == "double" else 0.35
            zone = (a, at - max(deep, 0.5), b, at + max(deep, 0.5)) if axis == "h" else (at - max(deep, 0.5), a, at + max(deep, 0.5), b)
            for other in self.rooms:
                if overlaps(zone, (other.x0, other.y0, other.x1, other.y1)):
                    other.blocked.append(zone)
            return True
        return False

    def windows(self, room, share=0.75):
        for side in SIDES:
            axis, at, start, end, outside = self.wall_line(room, side)
            if not outside or not self.chance(share):
                continue
            width = min(end - start - 0.3, self.u(0.5, 2.6))
            if width < 0.4:
                continue
            a = start + self.u(0.1, max(0.11, end - start - width - 0.1)) if self.chance(0.4) else (start + end - width) / 2
            if not self.taken(axis, at, a, a + width):
                self.openings.append(Opening("window", axis, at, a, a + width))

    # what stands in each kind of room

    def furnish(self, room):
        if self.furnished:
            getattr(self, "_" + room.kind, lambda _room: None)(room)

    def _bedroom(self, room):
        double = room.area > 8.5 and self.chance(0.7)
        beds = 1 if double or self.chance(0.6) else 2
        sample = self.piece("bed_double" if double else "bed_single")
        sides = [side for side in SIDES if (room.w if side in ("north", "south") else room.h) > sample.w + 0.3]
        for _ in range(beds):
            bed = self.again(sample)
            side = self.on_wall(room, bed, sides=sides or SIDES, shares=(0.5, 0.5, 0.0, 1.0) if double else (0.0, 1.0, None), off=self.u(0, 0.05))
            if side is None:
                continue
            for step in self.rng.permutation([-1, 1])[: int(self.rng.integers(0, 3))]:
                table = self.extra("night_table")
                reach = bed.w / 2 + table.w / 2 + self.u(0.02, 0.1)
                table.angle = bed.angle
                along = np.array([math.cos(math.radians(bed.angle)), math.sin(math.radians(bed.angle))]) * reach * step
                back = np.array([math.sin(math.radians(bed.angle)), -math.cos(math.radians(bed.angle))]) * (bed.d - table.d) / 2
                table.x, table.y = bed.x + along[0] + back[0], bed.y + along[1] + back[1]
                self.add(room, table, 0.005)
        if self.chance(0.85):
            self.cabinets(room, min(self.u(0.9, 2.8), 0.8 * max(room.w, room.h)), self.u(0.5, 0.65), shares=(0.0, 1.0, 0.5))
        if self.chance(0.35):
            self.desk_at_wall(room)
        if self.chance(0.25):
            self.on_wall(room, self.extra("tv_bench"))
        if self.chance(0.2):
            self.corner_piece(room, "armchair")
        if self.chance(0.2):
            self.on_wall(room, self.piece("plant", (self.u(0.3, 0.6),) * 2), shares=(0.0, 1.0))
        if self.chance(0.12):
            self.rug(room)

    def rug(self, room):
        rug = self.extra("rug")
        rug.x, rug.y = (room.x0 + room.x1) / 2, (room.y0 + room.y1) / 2
        box = rug.bounds()
        if box[0] > room.x0 and box[1] > room.y0 and box[2] < room.x1 and box[3] < room.y1:
            self.pieces.insert(0, rug)

    def desk_at_wall(self, room, chairs=1):
        """A desk with its long side on the wall and a chair in front of it."""
        chair = self.piece("chair")
        table = self.piece("table", (self.u(0.9, 1.6), self.u(0.5, 0.75)), style=self.pick(["desk", "plain", self.pick(self.page_styles["table"])])
                           if not self.kept_apart else None)
        tuck = self.u(-0.1, chair.d * 0.5)
        holder = Placed(None, "group", table.drawing, table.w, table.d + chair.d - tuck)
        for side in self.rng.permutation(list(SIDES)):
            for share in (0.0, 1.0, self.u(0.2, 0.8)):
                self.stand(room, holder, str(side), share, self.u(0, 0.04))
                turn = math.radians(holder.angle)
                front = np.array([-math.sin(turn), math.cos(turn)])
                table.angle = holder.angle
                table.x, table.y = np.array([holder.x, holder.y]) - front * (holder.d - table.d) / 2
                chair.angle = holder.angle + 180
                chair.x, chair.y = np.array([table.x, table.y]) + front * (table.d / 2 - tuck + chair.d / 2)
                chair.cut_front = chair.d / 2 - tuck if tuck > 0.03 else None
                if self.free(room, holder.bounds()):
                    room.blocked.append(holder.bounds())
                    self.pieces.extend([chair, table])
                    return True
        return False

    def corner_piece(self, room, name):
        piece = self.piece(name)
        side = self.on_wall(room, piece, shares=(0.0, 1.0), off=self.u(0.02, 0.2))
        if side and self.chance(0.3):          # turned towards the room
            piece.angle += self.pick([-45, 45, self.u(-30, 30)])
        return side

    def _living(self, room):
        corner = min(room.w, room.h) > 3.0 and self.chance(0.5)
        sofa = self.piece("sofa_corner" if corner else "sofa")
        side = self.on_wall(room, sofa, shares=(0.0, 1.0) if corner else (0.5, 0.5, None, 0.0, 1.0), off=self.u(0, 0.12))
        if side is None and corner:
            sofa = self.piece("sofa")
            side = self.on_wall(room, sofa, off=self.u(0, 0.12))
        if side:
            turn = math.radians(sofa.angle)
            front = np.array([-math.sin(turn), math.cos(turn)])
            across = np.array([math.cos(turn), math.sin(turn)])
            table = self.piece("table_round", (self.u(0.55, 1.0),) * 2) if self.chance(0.3) else self.piece("table", (self.u(0.7, 1.3), self.u(0.45, 0.75)))
            reach = sofa.d / 2 + self.u(0.25, 0.5) + table.d / 2
            shift = 0.4 if corner and not sofa.mirror else -0.4 if corner else 0.0
            table.angle = sofa.angle
            table.x, table.y = np.array([sofa.x, sofa.y]) + front * reach + across * shift
            if self.chance(0.85):
                self.add(room, table, 0.05)
            seat = self.piece("armchair")
            for sign in self.rng.permutation([-1, 1])[: int(self.rng.integers(0, 3))]:
                other = self.again(seat)
                if self.chance(0.5):           # on a side of the coffee table, facing it
                    other.angle = sofa.angle + (90 if sign > 0 else 270)
                    spot = np.array([table.x, table.y]) + across * sign * (table.w / 2 + other.d / 2 + self.u(0.2, 0.45))
                else:                          # across from the sofa
                    other.angle = sofa.angle + 180 + (self.u(-25, 25) if self.chance(0.4) else 0)
                    spot = np.array([table.x, table.y]) + front * (table.d / 2 + other.d / 2 + self.u(0.2, 0.5)) + across * sign * (other.w / 2 + 0.05)
                other.x, other.y = spot
                self.add(room, other, 0.03)
        if self.chance(0.6):
            self.on_wall(room, self.extra("tv_bench"), shares=(0.5, None, 0.5))
        for _ in range(int(self.rng.integers(0, 3))):
            self.on_wall(room, self.piece("plant", (self.u(0.35, 0.8),) * 2), shares=(0.0, 1.0))
        if self.chance(0.3):
            self.cabinets(room, self.u(0.8, 2.0), self.u(0.3, 0.45))
        if room.area > 22 and self.chance(0.65):
            self._dining(room)
        if self.chance(0.15):
            self.rug(room)

    def _dining(self, room):
        chair = self.piece("chair")
        if self.chance(0.33):
            table = self.piece("table_round", (self.u(0.8, 1.5),) * 2)
            count = int(self.rng.integers(2, 7)) if table.w > 1.05 else int(self.rng.integers(2, 5))
        else:
            count = self.pick([2, 4, 4, 4, 6, 6, 6, 8])
            seats = math.ceil(count / 2)
            table = self.piece("table", (seats * self.u(0.56, 0.75) + self.u(0.05, 0.25), self.u(0.7, 1.05)))
        angle = self.pick([0, 0, 90, 90]) if self.chance(0.85) else self.u(0, 180)
        pieces = lambda x, y: self.table_set(x, y, count, angle=angle, table=table, chair=chair)
        centre = pieces((room.x0 + room.x1) / 2, (room.y0 + room.y1) / 2)
        if not (self.chance(0.6) and self.add(room, centre, 0.05)):
            self.in_free_space(room, pieces, 14)

    def _kitchen(self, room):
        deep = self.u(0.52, 0.65)
        sides = self.pick([("north",), ("north", "west"), ("north", "east"), ("south", "west"), ("east",), ("west",), ("south",),
                           ("north", "west", "east"), ("south", "east")])
        strips = []
        for index, side in enumerate(sides):
            length = room.w if side in ("north", "south") else room.h
            if index:                          # start where the first counter ends
                length -= deep
            length *= 1.0 if self.chance(0.6) else self.u(0.6, 0.95)
            strip = self.extra("counter", (max(0.6, length), deep))
            share = 0.0 if not index and self.chance(0.7) else 1.0
            if index:
                share = 1.0 if sides[0] == "north" else 0.0
            self.stand(room, strip, side, share, 0.0)
            strips.append(strip)
            self.pieces.append(strip)          # a counter may run under a window or past a door
            room.blocked.append(strip.bounds())
        fitted = []
        for name in self.rng.permutation(["kitchen_sink", "stove", "washing_machine"]):
            name = str(name)
            if name == "washing_machine" and not self.chance(0.12):
                continue
            strip = self.pick(strips)
            piece = self.piece(name)
            piece.d = min(piece.d, deep - 0.04) if name != "washing_machine" else piece.d
            piece = self.piece(name, (piece.w, piece.d), piece.style)
            if piece.w > strip.w - 0.1:
                continue
            for _ in range(8):
                shift = self.u(-(strip.w - piece.w) / 2 + 0.05, (strip.w - piece.w) / 2 - 0.05)
                turn = math.radians(strip.angle)
                piece.angle = strip.angle
                piece.x, piece.y = strip.x + math.cos(turn) * shift, strip.y + math.sin(turn) * shift
                if not any(overlaps(piece.bounds(), other, 0.05) for other in fitted):
                    fitted.append(piece.bounds())
                    self.pieces.append(piece)
                    break
        if self.chance(0.8):
            self.on_wall(room, self.piece("fridge"), shares=(0.0, 1.0, None), off=self.u(0, 0.05))
        if self.chance(0.4):
            self._dining(room)
        elif self.chance(0.15):
            self.ledge(room)
        elif min(room.w, room.h) > 3.3 and self.chance(0.4):   # an island with stools
            island = self.extra("counter", (self.u(1.2, 2.2), self.u(0.6, 0.9)))
            stool = self.piece("chair", (0.36, 0.36) if not self.kept_apart else None, "stool" if not self.kept_apart else None)
            island.x, island.y, island.angle = (room.x0 + room.x1) / 2, (room.y0 + room.y1) / 2, 0.0 if room.w > room.h else 90.0
            turn = math.radians(island.angle)
            group, count = [island], int(self.rng.integers(2, 5))
            for index in range(count):
                seat = self.again(stool)
                along = -island.w / 2 + island.w * (index + 0.5) / count
                away = island.d / 2 + seat.d / 2 + 0.04
                seat.x = island.x + math.cos(turn) * along - math.sin(turn) * away
                seat.y = island.y + math.sin(turn) * along + math.cos(turn) * away
                seat.angle = island.angle + 180
                group.append(seat)
            self.add(room, group, 0.1)

    def _bath(self, room):
        order = ["wet", "toilet", "basin"]
        if self.chance(0.5):
            order = ["toilet", "basin", "wet"]
        for item in order:
            if item == "toilet":
                self.on_wall(room, self.piece("toilet"), shares=(0.15, 0.85, 0.5, None, None), off=self.u(0, 0.05))
                if self.chance(0.06):
                    self.on_wall(room, self.extra("urinal"), off=0.0)
            elif item == "basin":
                basin = self.piece("wash_basin")
                if basin.style == "corner":
                    self.in_corner(room, basin)
                elif self.chance(0.4) and basin.style in ("oval", "vessel", "rect_oval", "half_round", "trough", "rect"):
                    self.basin_counter(room, basin, 1 if self.chance(0.7) else 2)
                else:
                    self.on_wall(room, basin, off=self.u(0, 0.03))
            elif self.chance(0.88):
                if min(room.w, room.h) > 1.5 and self.chance(0.5):
                    tub = self.piece("bathtub")
                    if tub.style == "corner":
                        self.in_corner(room, tub)
                    else:
                        self.on_wall(room, tub, shares=(0.0, 1.0), off=self.u(0, 0.02))
                else:
                    self.in_corner(room, self.piece("shower"))
        if self.chance(0.16):
            self.on_wall(room, self.piece("washing_machine"), shares=(0.0, 1.0))
        if min(room.w, room.h) > 1.6 and self.chance(0.15):
            self.turning_circle(room)

    def turning_circle(self, room):
        """The free circle a wheelchair needs, drawn over the floor of an accessible toilet."""
        ring = Drawing().oval(0, 0, 0.75, 0.75, dash=self.chance(0.8))
        self.pieces.append(Placed(None, "turning", ring, 1.5, 1.5, (room.x0 + room.x1) / 2, (room.y0 + room.y1) / 2))

    def in_corner(self, room, piece):
        """Put a piece in a corner. Its own corner is top-left (back at the top, side at the left)."""
        for x_side, y_side in self.rng.permutation([(0, 0), (0, 1), (1, 0), (1, 1)]):
            piece.mirror = False
            piece.angle = {(0, 0): 0.0, (1, 0): 90.0, (1, 1): 180.0, (0, 1): 270.0}[(int(x_side), int(y_side))]
            w, d = (piece.w, piece.d) if piece.angle in (0.0, 180.0) else (piece.d, piece.w)
            piece.x = room.x0 + w / 2 if not x_side else room.x1 - w / 2
            piece.y = room.y0 + d / 2 if not y_side else room.y1 - d / 2
            if self.add(room, piece, 0.005):
                return True
        return False

    def basin_counter(self, room, basin, count, sides=SIDES):
        """A worktop with one or more basins set into it."""
        top = self.extra("counter", (max(count * (basin.w + self.u(0.12, 0.4)), basin.w + 0.2), basin.d + self.u(0.06, 0.16)))
        side = self.on_wall(room, top, sides=sides, off=0.0)
        if side is None:
            return None
        turn = math.radians(top.angle)
        for index in range(count):
            bowl = self.again(basin)
            along = -top.w / 2 + top.w * (index + 0.5) / count
            bowl.angle = top.angle
            bowl.x, bowl.y = top.x + math.cos(turn) * along, top.y + math.sin(turn) * along
            self.pieces.append(bowl)
        return side

    def _laundry(self, room):
        machine = self.piece("washing_machine")
        for _ in range(self.pick([1, 1, 2])):
            self.on_wall(room, self.again(machine), shares=(0.0, 1.0, None), off=self.u(0, 0.05))
        if self.chance(0.5):
            self.cabinets(room, self.u(0.6, 2.4), self.u(0.38, 0.6))
        if self.chance(0.4):
            self.on_wall(room, self.extra("counter", (self.u(0.8, 1.6), 0.6)))

    def _office(self, room):
        chair, visitor = self.piece("chair"), self.piece("chair")
        table = self.piece("table", (self.u(1.2, 1.8), self.u(0.6, 0.85)))
        def group(x, y):
            angle = self.pick([0, 90, 180, 270])
            c, s = math.cos(math.radians(angle)), math.sin(math.radians(angle))
            result = []
            spots = [(0.0, -(table.d / 2 + chair.d / 2 + self.u(-0.15, 0.15)), 0.0, chair)]
            for index in range(self.pick([0, 1, 2, 2])):
                spots.append(((-0.35, 0.35)[index], table.d / 2 + visitor.d / 2 + self.u(-0.1, 0.12), 180.0, visitor))
            for px, py, turn, sample in spots:
                seat = self.again(sample)
                seat.x, seat.y, seat.angle = x + c * px - s * py, y + s * px + c * py, angle + turn + self.rng.normal(0, 3)
                result.append(seat)
            desk = self.again(table)
            desk.x, desk.y, desk.angle = x, y, angle
            return [*result, desk]
        self.in_free_space(room, group, 16, 0.03)
        cabinet = self.piece("storage", (self.pick([0.45, 0.6, 0.9, 1.2, 1.8]), self.u(0.38, 0.6)))
        for _ in range(int(self.rng.integers(0, 4))):
            self.on_wall(room, self.again(cabinet), off=0.0)
        if room.area > 14 and self.chance(0.4):
            self.on_wall(room, self.piece("sofa"))
        if room.area > 14 and self.chance(0.35):
            round_table = self.piece("table_round", (self.u(0.8, 1.2),) * 2)
            self.in_free_space(room, lambda x, y: self.table_set(x, y, self.pick([2, 3, 4]), table=self.again(round_table), chair=visitor), 10)
        if self.chance(0.3):
            self.on_wall(room, self.piece("plant", (self.u(0.35, 0.6),) * 2), shares=(0.0, 1.0))
        if self.chance(0.2):
            self.desk_at_wall(room)

    def _open_office(self, room):
        chair = self.piece("chair")
        desk = self.piece("table", (self.u(0.9, 1.5), self.u(0.5, 0.75)), style=self.pick(["plain", "desk", "plain", "split"]) if not self.kept_apart else None)
        columns = int(self.rng.integers(1, 6))
        double = self.chance(0.8)
        turned = self.chance(0.5)
        gap = self.u(-0.12, 0.2)
        screens = self.pick([None, None, None, "middle", "all", "all"])
        aisle = self.u(0.7, 1.4)
        length = columns * desk.w
        across = (2 if double else 1) * (desk.d + chair.d + gap)
        step_x, step_y = (across + aisle, length + aisle) if turned else (length + aisle, across + aisle)
        x = room.x0 + 0.3 + (across if turned else length) / 2
        while x < room.x1 - 0.3:
            y = room.y0 + 0.3 + (length if turned else across) / 2
            while y < room.y1 - 0.3:
                if self.chance(0.9):
                    self.add(room, self.workstations(x, y, columns, double, desk, chair, gap, 90 if turned else 0, screens), 0.02)
                y += step_y
            x += step_x
        cabinet = self.piece("storage", (self.pick([0.45, 0.9, 1.2]), self.u(0.38, 0.5)))
        for _ in range(int(self.rng.integers(0, 6))):
            self.on_wall(room, self.again(cabinet), off=0.0)

    def workstations(self, cx, cy, columns, double, desk, chair, gap, angle, screens=None):
        """Desks side by side, one or two rows, with a chair each and sometimes a low partition between them."""
        c, s = math.cos(math.radians(angle)), math.sin(math.radians(angle))
        seats, tops = [], []
        half, deep, shift = columns * desk.w / 2, desk.d * (1 if double else 0.5), 0.0 if double else (chair.d + gap) / 2
        lines = Drawing()
        if screens:
            middle = 0.0 if double else shift + desk.d / 2
            lines.line(-half, middle, half, middle, weight=2.4)
        if screens == "all":
            for index in range(columns + 1):
                lines.line(index * desk.w - half, shift - deep, index * desk.w - half, shift + deep, weight=2.4)
        walls = [Placed(None, "screens", lines, 2 * half, 2 * deep, cx, cy, angle)] if screens else []
        for row in ((-1, 1) if double else (-1,)):
            for index in range(columns):
                x = (index - (columns - 1) / 2) * desk.w
                y = row * desk.d / 2 if double else (chair.d + gap) / 2
                away = row * (desk.d / 2 + gap + chair.d / 2)
                top, seat = self.again(desk), self.again(chair)
                turn = 0.0 if row < 0 else 180.0
                top.x, top.y, top.angle = cx + c * x - s * y, cy + s * x + c * y, angle + turn
                seat.x, seat.y = cx + c * x - s * (y + away), cy + s * x + c * (y + away)
                seat.angle = angle + turn
                if gap < -0.03:
                    seat.cut_front = chair.d / 2 + gap
                tops.append(top)
                if self.chance(0.95):
                    seats.append(seat)
        return [*seats, *tops, *walls]

    def _meeting(self, room):
        long_side = max(room.w, room.h)
        count = int(min(16, max(4, 2 * round((long_side - 1.6) / self.u(0.6, 0.85)))))
        if self.chance(0.2):
            table = self.piece("table_round", (self.u(1.0, 1.6),) * 2)
            count = int(self.rng.integers(4, 9))
        else:
            seats = max(1, count // 2 - (1 if self.chance(0.5) else 0))
            table = self.piece("table", (min(long_side - 1.5, max(1.2, seats * self.u(0.6, 0.8))), self.u(0.8, 1.5)))
        self.add(room, self.table_set((room.x0 + room.x1) / 2, (room.y0 + room.y1) / 2, count, angle=0 if room.w > room.h else 90, table=table), 0.0)
        if self.chance(0.4):
            self.on_wall(room, self.extra("whiteboard"), off=0.0)
        if self.chance(0.3):
            self.cabinets(room, self.u(0.9, 1.8), 0.42, off=0.0)

    def _classroom(self, room):
        front = self.pick(SIDES)
        turn = {"north": 180.0, "south": 0.0, "west": 90.0, "east": 270.0}[front]     # pupils face the front
        length, across = (room.h, room.w) if front in ("north", "south") else (room.w, room.h)
        teacher = self.piece("table", (self.u(1.0, 1.5), self.u(0.5, 0.7)))
        chair = self.piece("chair")
        self.on_wall(room, self.extra("whiteboard"), sides=(front,), shares=(0.5,), off=0.0)
        seat = self.again(chair)
        off = chair.d + self.u(0.2, 0.7)
        if self.add(room, self.stand(room, teacher, front, self.pick([0.2, 0.5, 0.8]), off)):
            back = np.array([math.sin(math.radians(teacher.angle)), -math.cos(math.radians(teacher.angle))])
            seat.angle = teacher.angle
            seat.x, seat.y = np.array([teacher.x, teacher.y]) + back * (teacher.d / 2 + seat.d / 2 + self.u(-0.05, 0.1))
            self.add(room, seat, 0.0)
        style = self.pick(["tablet", "tablet", "tablet", None]) if not self.kept_apart else self.pick(["tablet_round", None])
        pupil = self.piece("chair", style=style)
        desks = style is None and self.chance(0.7)
        desk = self.piece("table", (self.pick([0.6, 1.2]), self.u(0.4, 0.55)), style="plain" if not self.kept_apart else None)
        step_x = (desk.w if desks else pupil.w) + self.u(0.06, 0.35)
        step_y = pupil.d + (desk.d if desks else 0) + self.u(0.15, 0.5)
        lead = off + teacher.d + self.u(0.5, 1.1)
        aisles = {int(value) for value in self.rng.integers(1, 9, int(self.rng.integers(0, 3)))}
        origin = {"north": (room.x0, room.y0), "south": (room.x0, room.y1), "west": (room.x0, room.y0), "east": (room.x1, room.y0)}[front]
        away = {"north": (0, 1), "south": (0, -1), "west": (1, 0), "east": (-1, 0)}[front]
        side = (1, 0) if front in ("north", "south") else (0, 1)
        row = lead
        while row + pupil.d < length - 0.2:
            column, index = self.u(0.25, 0.4) if row == lead else first, 0
            if row == lead:
                first = column
            while column + pupil.w < across - 0.2:
                at = np.array(origin) + np.array(side) * (column + (desk.w if desks else pupil.w) / 2) + np.array(away) * (row + pupil.d / 2)
                kid = self.again(pupil)
                kid.x, kid.y, kid.angle = at[0] + away[0] * (desk.d if desks else 0), at[1] + away[1] * (desk.d if desks else 0), turn
                group = [kid]
                if desks:
                    top = self.again(desk)
                    top.x, top.y = np.array([kid.x, kid.y]) - np.array(away) * (pupil.d / 2 + desk.d / 2 - 0.03)
                    top.angle = turn
                    group.append(top)
                if self.chance(0.97):
                    self.add(room, group, 0.0)
                column += step_x
                index += 1
                if index in aisles:
                    column += self.u(0.5, 0.9)
            row += step_y

    def _canteen(self, room):
        chair = self.piece("chair")
        round_top = self.chance(0.3)
        count = self.pick([2, 4, 4, 4, 6])
        if round_top:
            table = self.piece("table_round", (self.u(0.7, 1.3),) * 2)
        else:
            table = self.piece("table", (self.u(0.65, 0.8), self.u(0.65, 0.8)) if count == 2 or self.chance(0.3) else (self.u(1.1, 1.8), self.u(0.65, 0.9)))
        angle = self.pick([0, 90, 0, 90, 45]) if table.w < 1.0 else self.pick([0, 90])
        reach = max(table.w, table.d) / 2 + chair.d
        step = 2 * reach + self.u(0.3, 1.0)
        tuck = self.u(-0.1, chair.d * 0.45)
        for x in np.arange(room.x0 + reach + 0.1, room.x1 - reach, step):
            for y in np.arange(room.y0 + reach + 0.1, room.y1 - reach, step):
                if self.chance(0.93):
                    self.add(room, self.table_set(x, y, count, angle=angle, table=self.again(table), chair=chair, tuck=tuck), 0.05)

    def _washroom(self, room):
        """Cubicles along one wall, basins and urinals on the others."""
        side = "north" if room.w >= room.h else "west"
        if self.chance(0.5):
            side = {"north": "south", "west": "east"}[side]
        length = room.w if side in ("north", "south") else room.h
        wide, deep = self.u(0.8, 1.05), self.u(1.2, 1.6)
        sample = self.piece("toilet")
        for index in range(int((length - 0.1) // wide)):
            holder = Placed(None, "cubicle", sample.drawing, wide, deep)
            share = index * wide / max(1e-6, length - wide)
            if share > 1.0:
                break
            self.stand(room, holder, side, share, 0.0)
            if not self.free(room, holder.bounds(), -0.01):
                continue
            room.blocked.append(holder.bounds())
            bowl = self.again(sample)
            self.stand(room, bowl, side, 0.0, self.u(0, 0.02))
            turn = math.radians(holder.angle)
            front = np.array([-math.sin(turn), math.cos(turn)])
            across = np.array([math.cos(turn), math.sin(turn)])
            bowl.x, bowl.y = np.array([holder.x, holder.y]) - front * (deep - bowl.d) / 2 + front * 0.03
            self.pieces.append(bowl)
            stall = Drawing()
            stall.line(-wide / 2, -deep / 2, -wide / 2, deep / 2, weight=1.2)
            stall.line(wide / 2, -deep / 2, wide / 2, deep / 2, weight=1.2)
            stall.line(-wide / 2, deep / 2, -wide / 2 + 0.15, deep / 2, weight=1.2)
            stall.line(wide / 2 - 0.1, deep / 2, wide / 2, deep / 2, weight=1.2)
            inward = -1 if self.chance(0.6) else 1
            leaf = wide - 0.25
            stall.path([(-wide / 2 + 0.15, deep / 2), (-wide / 2 + 0.15, deep / 2 + inward * leaf)])
            stall.path(arc(-wide / 2 + 0.15, deep / 2, leaf, leaf, 0, 90 * inward, 10), weight=0.7)
            box = Placed(None, "cubicle", stall, wide, deep, holder.x, holder.y, holder.angle)
            self.pieces.append(box)
        others = [name for name in SIDES if name != side]
        basin = self.piece("wash_basin")
        if basin.style == "corner":
            basin = self.piece("wash_basin", style="oval" if not self.kept_apart else "half_round")
        if self.basin_counter(room, basin, int(self.rng.integers(1, 5)), others) is None:
            self.on_wall(room, self.again(basin), sides=others, off=0.0)
        if self.chance(0.5):
            urinal = self.extra("urinal")
            for _ in range(int(self.rng.integers(1, 5))):
                self.on_wall(room, self.again(urinal), sides=others, off=0.0, gap=0.2)

    def _bank(self, room):
        """A line of counters with staff behind it, desks for visitors and benches for people who wait.

        A counter that is divided into places looks like desks side by side, so its places are tables."""
        side = self.pick(SIDES)
        length = room.w if side in ("north", "south") else room.h
        staff = self.piece("chair", style=self.pick(["circle_back", "stool", self.pick(self.page_styles["chair"])]) if not self.kept_apart else None)
        pitch = self.u(1.0, 1.3)
        count = int((length - 1.0) // pitch)
        if count >= 2:
            behind = self.u(1.2, 1.8)
            line = self.extra("counter", (count * pitch, self.u(0.5, 0.7)))
            if self.add(room, self.stand(room, line, side, 0.5, behind)):
                turn = math.radians(line.angle)
                front, across = np.array([-math.sin(turn), math.cos(turn)]), np.array([math.cos(turn), math.sin(turn)])
                guest = self.piece("chair") if self.chance(0.5) else None
                desk = self.piece("table", (pitch, line.d)) if self.chance(0.75) else None
                if desk is not None:
                    self.pieces.remove(line)
                for index in range(count):
                    seat = self.again(staff)
                    at = np.array([line.x, line.y]) + across * ((index + 0.5) * pitch - line.w / 2)
                    seat.x, seat.y = at - front * (line.d / 2 + seat.d / 2 + self.u(-0.02, 0.1))
                    seat.angle = line.angle
                    self.add(room, seat, 0.0)
                    if guest is not None and self.chance(0.9):
                        other = self.again(guest)
                        other.x, other.y = at + front * (line.d / 2 + other.d / 2 + self.u(0.0, 0.2))
                        other.angle = line.angle + 180
                        self.add(room, other, 0.0)
                    if desk is not None:
                        place = self.again(desk)
                        place.x, place.y, place.angle = *at, line.angle
                        self.pieces.append(place)
        visitor = self.piece("chair")
        for _ in range(int(self.rng.integers(0, 6))):
            desk = self.piece("table", (self.u(1.1, 1.5), self.u(0.6, 0.75)))
            self.in_free_space(room, lambda x, y: self.table_set(x, y, self.pick([2, 3]), angle=self.pick([0, 90, 180, 270]), table=desk, chair=visitor, ends=False), 8)
        bench = self.extra("bench")
        for _ in range(int(self.rng.integers(0, 7))):
            def put(x, y):
                other = self.again(bench)
                other.x, other.y, other.angle = x, y, 0.0
                return other
            self.in_free_space(room, put, 6, 0.2)

    def _records(self, room):
        if self.chance(0.4):                   # cabinets along the walls instead of rows across the room
            deep = self.u(0.4, 0.62)
            for side in self.rng.permutation(list(SIDES))[: int(self.rng.integers(1, 4))]:
                length = (room.w if side in ("north", "south") else room.h) * self.u(0.45, 1.0)
                self.cabinets(room, max(0.6, length - 0.1), deep, sides=(str(side),), shares=(0.0, 1.0, 0.5), off=0.0)
            return
        style = self.pick(self.page_styles["storage"])
        units = 1 if style in shapes.ONE_UNIT_STYLES else int(self.rng.integers(1, 4))
        unit = self.piece("storage", (self.u(0.8, 1.2) * units, self.u(0.4, 0.55)), style)
        double = self.chance(0.6)
        step = (2 if double else 1) * unit.d + self.u(0.7, 1.1)
        y = room.y0 + unit.d / 2 + 0.02
        while y + unit.d < room.y1:
            x = room.x0 + unit.w / 2 + 0.05
            while x + unit.w / 2 < room.x1:
                back = self.again(unit)
                back.x, back.y, back.angle = x, y, 180.0 if double else 0.0
                self.add(room, back, 0.0)
                if double:
                    other = self.again(unit)
                    other.x, other.y, other.angle = x, y + unit.d, 0.0
                    self.add(room, other, 0.0)
                x += unit.w + (0.0 if self.chance(0.7) else self.u(0.4, 0.9))
            y += step

    def _dormitory(self, room):
        bed = self.piece("bed_single")
        sides = ("north", "south") if room.w >= room.h else ("west", "east")
        length = room.w if room.w >= room.h else room.h
        step = bed.w + self.u(0.4, 1.1)
        for side in sides:
            if self.chance(0.12):
                continue
            for along in np.arange(0.05, length - bed.w, step):
                self.add(room, self.stand(room, self.again(bed), side, along / max(1e-6, length - bed.w), self.u(0, 0.02)))
        locker = self.piece("storage", (self.u(0.4, 1.2), self.u(0.4, 0.6)))
        for _ in range(int(self.rng.integers(1, 5))):
            self.on_wall(room, self.again(locker), off=0.0)
        for _ in range(int(self.rng.integers(0, 3))):
            self.desk_at_wall(room)

    def _pantry(self, room):
        self._kitchen(room)
        if self.chance(0.4):
            self.ledge(room)
        if self.chance(0.6):
            self._dining(room)

    def _lounge(self, room):
        seat = self.piece(self.pick(["armchair", "sofa", "armchair"]))
        for _ in range(int(self.rng.integers(2, 7))):
            self.on_wall(room, self.again(seat), shares=(None, None, 0.0, 1.0), off=self.u(0, 0.15))
        table = self.piece("table_round", (self.u(0.5, 0.9),) * 2) if self.chance(0.5) else self.piece("table", (self.u(0.6, 1.2), self.u(0.45, 0.7)))
        self.in_free_space(room, lambda x, y: self.table_set(x, y, 0, table=self.again(table)), 8)
        self.on_wall(room, self.piece("plant", (self.u(0.4, 0.8),) * 2), shares=(0.0, 1.0))

    def _garage(self, room):
        car = self.extra("car")
        car.x, car.y, car.angle = (room.x0 + room.x1) / 2, (room.y0 + room.y1) / 2, 0.0 if room.h > room.w else 90.0
        self.add(room, car)

    def _shaft(self, room):
        box = self.extra("void_cross", (room.w - self.u(0, 0.2), room.h - self.u(0, 0.2)))
        box.x, box.y = (room.x0 + room.x1) / 2, (room.y0 + room.y1) / 2
        self.pieces.append(box)

    def _stairs(self, room):
        steps = Drawing()
        along_x = room.w > room.h
        length, across = (room.w, room.h) if along_x else (room.h, room.w)
        run = min(length, self.u(2.4, 4.0))
        for value in np.arange(0, run, 0.27):
            steps.line(-across / 2, -length / 2 + value, across / 2, -length / 2 + value)
        if across > 1.7:
            steps.line(0, -length / 2, 0, -length / 2 + run)
        lane = across / 4 if across > 1.7 else 0
        steps.line(lane, -length / 2 + 0.2, lane, -length / 2 + run - 0.1)
        steps.path([(lane - 0.09, -length / 2 + run - 0.3), (lane, -length / 2 + run - 0.1), (lane + 0.09, -length / 2 + run - 0.3)])
        if self.chance(0.7):
            steps.text(lane + 0.2, -length / 2 + 0.5, self.pick(["UP", "DN", "DOWN", "UP"]), 0.2)
        if self.chance(0.5):
            cut = -length / 2 + run * 0.55
            steps.path([(-across / 2, cut + 0.3), (-0.1, cut), (0.05, cut + 0.18), (0.12, cut - 0.18), (0.25, cut), (across / 2, cut - 0.3)])
        self.pieces.append(Placed(None, "stairs", steps, across, length, (room.x0 + room.x1) / 2, (room.y0 + room.y1) / 2, 90.0 if along_x else 0.0))

    def _plant_room(self, room):
        for _ in range(int(self.rng.integers(1, 5))):
            self.on_wall(room, self.extra(self.pick(["machine_box", "machine_box", "tank"])), off=self.u(0.05, 0.3))


TITLES = {
    "bedroom": ["BEDROOM", "BEDROOM 1", "BEDROOM 2", "MASTER BEDROOM", "MASTER BEDRM", "Bedroom", "Primary Bedroom", "GUEST ROOM", "KIDS ROOM", "BEDRM 3", "MAID'S ROOM"],
    "living": ["LIVING ROOM", "LIVING AREA", "FAMILY ROOM", "Living Room", "SALA", "SITTING ROOM", "LANAI"],
    "dining": ["DINING", "DINING AREA", "DINING ROOM", "Dining Room"],
    "kitchen": ["KITCHEN", "KITCHEN", "Kitchen", "DIRTY KITCHEN"],
    "pantry": ["PANTRY", "PANTRY AREA", "STAFF PANTRY"],
    "bath": ["T&B", "TOILET & BATH", "BATH", "Bathroom 1", "C.R.", "TOILET", "BATHROOM", "T. & B.", "PWD TOILET"],
    "laundry": ["LAUNDRY", "SERVICE AREA", "UTILITY", "WASH AREA"],
    "office": ["OFFICE", "MANAGER'S OFFICE", "CLINIC", "GUIDANCE OFFICE", "ADMIN OFFICE", "REGISTRAR", "STUDY", "DIRECTOR", "ACCOUNTING"],
    "open_office": ["OPEN OFFICE", "WORK AREA", "BACK OFFICE", "OPERATIONS", "COMPUTER ROOM", "FACULTY ROOM", "PRODUCTION AREA"],
    "meeting": ["MEETING ROOM", "CONFERENCE ROOM", "BOARD ROOM", "TRAINING ROOM", "CONFERENCE"],
    "classroom": ["CLASSROOM", "CLASSROOM 1", "LECTURE ROOM", "CLASSROOM 204", "TRAINING ROOM"],
    "canteen": ["CANTEEN", "LIBRARY", "CAFETERIA", "DINING HALL", "FOOD COURT", "RESTAURANT", "MESS HALL"],
    "washroom": ["MALE", "FEMALE", "MALE TOILET", "FEMALE TOILET", "WASHROOM", "MALE CR", "LADIES"],
    "bank": ["BANKING HALL", "LOBBY", "TELLERS", "BANK LOBBY", "CUSTOMER AREA", "TRANSACTION HALL"],
    "records": ["RECORDS ROOM", "STORAGE", "FILE ROOM", "SUPPLY ROOM", "STOCK ROOM", "ARCHIVE", "VAULT"],
    "dormitory": ["DORMITORY", "WARD", "QUARTERS", "DORM ROOM", "BARRACKS", "SLEEPING QUARTER"],
    "lounge": ["LOUNGE", "WAITING AREA", "LOBBY", "RECEPTION"],
    "garage": ["GARAGE", "CARPORT", "PARKING"],
    "stairs": ["", "STAIR", "FIRE EXIT", "FE STAIR"],
    "shaft": ["", "ELEV", "OPEN TO BELOW", "DUCT", "SHAFT"],
    "plant_room": ["ELECTRICAL ROOM", "GENSET ROOM", "PUMP ROOM", "MECHANICAL", "SERVER ROOM", "IDF ROOM", "A.H.U."],
    "hall": ["HALLWAY", "CORRIDOR", "HALL", "FOYER", "ENTRY", ""],
    "empty": ["ROOM", "FUTURE EXPANSION", "BALCONY", "TERRACE", "OPEN SPACE", "MULTI-PURPOSE", "VACANT", ""],
}

HOME_SMALL = ["bath"] * 10 + ["laundry"] * 2 + ["stairs", "empty", "records", "shaft"]
HOME_MEDIUM = ["bedroom"] * 8 + ["kitchen"] * 5 + ["dining"] * 2 + ["office", "living", "laundry", "empty", "stairs"]
HOME_LARGE = ["living"] * 6 + ["bedroom"] * 5 + ["dining"] * 2 + ["kitchen"] * 3 + ["garage", "lounge", "empty"]
WORK_SMALL = ["bath"] * 4 + ["washroom"] * 3 + ["office"] * 4 + ["records"] * 2 + ["pantry", "pantry", "plant_room", "shaft", "stairs", "shaft"]
WORK_MEDIUM = ["office"] * 5 + ["meeting"] * 4 + ["washroom"] * 4 + ["pantry"] * 3 + ["records"] * 2 + ["dormitory", "lounge", "plant_room", "stairs", "classroom"]
WORK_LARGE = ["open_office"] * 5 + ["classroom"] * 4 + ["bank"] * 4 + ["canteen"] * 4 + ["dormitory"] * 2 + ["lounge", "meeting", "empty"]


def make_building(rng, *, home=None, kept_apart=False, furnished=True):
    """One floor: a home (many small rooms) or a workplace (halls, corridors, washrooms)."""
    b = Building(rng, kept_apart=kept_apart, furnished=furnished)
    home = b.chance(0.5) if home is None else home
    if home:
        b.w, b.h = round(b.u(6.0, 16.0), 2), round(b.u(5.5, 13.0), 2)
        rects = b.divide((0.0, 0.0, b.w, b.h), 4.0, 24.0, 1.55)
    else:
        b.w, b.h = round(b.u(9.0, 30.0), 2), round(b.u(8.0, 20.0), 2)
        plan = b.pick(["corridor", "hall", "mixed"])
        whole = (0.0, 0.0, b.w, b.h)
        if plan == "corridor" and b.h > 9.0:
            middle, wide = b.h * b.u(0.4, 0.6), b.u(1.3, 2.4)
            low, high = round(middle - wide / 2, 2), round(middle + wide / 2, 2)
            b.lines += [(0.0, low, b.w, low), (0.0, high, b.w, high)]
            rects = [(0.0, low, b.w, high)]
            for y0, y1 in ((0.0, low), (high, b.h)):
                rects += b.divide((0.0, y0, b.w, y1), b.u(8, 16), b.u(20, 60), 2.0)
        elif plan == "hall":
            cut = round(b.w * b.u(0.18, 0.4), 2)
            b.lines.append((cut, 0.0, cut, b.h))
            rects = [*b.divide((0.0, 0.0, cut, b.h), 6.0, 20.0, 1.7), *b.divide((cut, 0.0, b.w, b.h), 60.0, 200.0, 4.5)]
        else:
            rects = b.divide(whole, 8.0, b.u(25, 90), 2.0)
    b.close_rooms(rects)
    order = sorted(b.rooms, key=lambda room: -room.area)
    for index, room in enumerate(order):
        narrow = min(room.w, room.h)
        if narrow < 1.05 or max(room.w, room.h) > 4.5 * narrow and narrow < 2.6:
            room.kind = "hall"
        elif home:
            room.kind = "living" if index == 0 and b.chance(0.75) else b.pick(HOME_SMALL if room.area < 6.0 else HOME_MEDIUM if room.area < 16 else HOME_LARGE)
        else:
            room.kind = b.pick(WORK_SMALL if room.area < 9.0 else WORK_MEDIUM if room.area < 28 else WORK_LARGE)
        if room.kind == "shaft" and room.area > 9 or room.kind == "garage" and (room.area < 14 or narrow < 2.6):
            room.kind = "empty"
        room.title = b.pick(TITLES[room.kind])
    for room in b.rooms:
        if room.kind == "shaft":
            continue
        b.door(room, width=b.u(1.3, 1.8) if room.area > 40 and b.chance(0.6) else None)
        b.windows(room)
    b.door(order[0], width=b.u(0.9, 1.7), outside=True)
    if not home:
        step_x, step_y = b.w / max(1, round(b.w / b.u(4.5, 7.5))), b.h / max(1, round(b.h / b.u(4.5, 7.5)))
        side = b.u(0.28, 0.55)
        if b.chance(0.75):
            b.columns = [(x, y, side) for x in np.arange(0, b.w + 0.1, step_x) for y in np.arange(0, b.h + 0.1, step_y)]
            for x, y, size in b.columns:
                box = (x - size / 2, y - size / 2, x + size / 2, y + size / 2)
                for room in b.rooms:
                    if overlaps(box, (room.x0, room.y0, room.x1, room.y1)):
                        room.blocked.append(box)
    for room in b.rooms:
        b.furnish(room)
    if b.chance(0.15 if home else 0.4):
        b.put_codes()
    return b


# ---------------------------------------------------------------- drawing


class Canvas:
    """A page in colour, drawn ``zoom`` times larger and shrunk at the end so thin lines look right."""

    def __init__(self, width, height, zoom):
        self.zoom = zoom
        self.pixels = np.full((int(height * zoom), int(width * zoom), 3), 255, dtype=np.uint8)

    def path(self, points, *, closed=False, ink=(0, 0, 0), width=1.0, dash=None, fill=None):
        points = np.asarray(points) * self.zoom
        thick = max(1, int(round(width * self.zoom)))
        fixed = np.round(np.clip(points, -30000, 30000) * 16).astype(np.int32)
        if fill is not None:
            cv2.fillPoly(self.pixels, [fixed], fill, cv2.LINE_AA, 4)
        if ink is None:
            return
        if dash:
            lines = [np.round(part * 16).astype(np.int32) for part in dashes(points, closed, dash[0] * self.zoom, dash[1] * self.zoom)]
            if lines:
                cv2.polylines(self.pixels, lines, False, ink, thick, cv2.LINE_AA, 4)
        else:
            cv2.polylines(self.pixels, [fixed], closed, ink, thick, cv2.LINE_AA, 4)

    def text(self, x, y, value, height, *, ink=(0, 0, 0), font="cad", angle=0, bold=False, halo=False):
        if not value or height * self.zoom < 4:
            return
        mask = text_mask(str(value), max(5, int(round(height * self.zoom))), font, int(angle) % 360, bold)
        h, w = mask.shape
        x0, y0 = int(round(x * self.zoom - w / 2)), int(round(y * self.zoom - h / 2))
        ax, ay = max(0, -x0), max(0, -y0)
        bx, by = min(w, self.pixels.shape[1] - x0), min(h, self.pixels.shape[0] - y0)
        if bx <= ax or by <= ay:
            return
        area = self.pixels[y0 + ay:y0 + by, x0 + ax:x0 + bx]
        cover = mask[ay:by, ax:bx, None].astype(np.float32) / 255
        if halo:
            area[:] = 255
        area[:] = (area * (1 - cover) + np.array(ink, dtype=np.float32) * cover).astype(np.uint8)

    def finish(self, width, height):
        if self.zoom == 1:
            return self.pixels
        return cv2.resize(self.pixels, (int(width), int(height)), interpolation=cv2.INTER_AREA)


def dashes(points, closed, on, off):
    if closed:
        points = np.concatenate([points, points[:1]])
    lengths = np.hypot(*np.diff(points, axis=0).T)
    total = float(lengths.sum())
    if total <= 0 or total / max(on + off, 1e-6) > 4000:
        return []
    reach = np.concatenate([[0.0], np.cumsum(lengths)])
    result, at = [], 0.0
    while at < total:
        stops = np.concatenate([[at], reach[(reach > at) & (reach < min(at + on, total))], [min(at + on, total)]])
        result.append(np.stack([np.interp(stops, reach, points[:, 0]), np.interp(stops, reach, points[:, 1])], axis=1))
        at += on + off
    return result


FONT_FILES = {"sans": "DejaVuSans.ttf", "narrow": "DejaVuSansDisplay.ttf", "mono": "DejaVuSansMono.ttf", "serif": "STIXGeneral.ttf"}


@lru_cache(maxsize=64)
def _font(name, size):
    # Open fonts that come with matplotlib (DejaVu and STIX), found without loading matplotlib itself.
    folder = Path(find_spec("matplotlib").origin).parent / "mpl-data" / "fonts" / "ttf"
    return ImageFont.truetype(str(folder / FONT_FILES[name]), size)


@lru_cache(maxsize=4096)
def text_mask(value, height, font, angle, bold):
    if font in ("cad", "plain", "script"):
        face = {"cad": cv2.FONT_HERSHEY_SIMPLEX, "plain": cv2.FONT_HERSHEY_DUPLEX, "script": cv2.FONT_HERSHEY_SCRIPT_SIMPLEX}[font]
        scale = height / 21.0
        thick = max(1, int(round(height * (0.13 if bold else 0.07))))
        (w, h), base = cv2.getTextSize(value, face, scale, thick)
        mask = np.zeros((h + base + 2 * thick + 2, w + 2 * thick + 2), dtype=np.uint8)
        cv2.putText(mask, value, (thick + 1, h + thick + 1), face, scale, 255, thick, cv2.LINE_AA)
    else:
        face = _font("sans" if font == "narrow" else font, max(6, int(height * 1.35)))
        x0, y0, x1, y1 = face.getbbox(value, stroke_width=int(bold))
        image = Image.new("L", (max(1, x1 - x0 + 2), max(1, y1 - y0 + 2)), 0)
        ImageDraw.Draw(image).text((1 - x0, 1 - y0), value, fill=255, font=face, stroke_width=int(bold))
        mask = np.asarray(image)
        if font == "narrow":
            mask = cv2.resize(mask, (max(1, int(mask.shape[1] * 0.8)), mask.shape[0]), interpolation=cv2.INTER_AREA)
    if angle % 90 == 0:
        return np.ascontiguousarray(np.rot90(mask, k=(-angle // 90) % 4))
    h, w = mask.shape
    c, s = abs(math.cos(math.radians(angle))), abs(math.sin(math.radians(angle)))
    size = (int(w * c + h * s) + 2, int(w * s + h * c) + 2)
    turn = cv2.getRotationMatrix2D((w / 2, h / 2), -angle, 1.0)
    turn[:, 2] += (size[0] / 2 - w / 2, size[1] / 2 - h / 2)
    return cv2.warpAffine(mask, turn, size, flags=cv2.INTER_LINEAR)


class Look:
    """How one sheet is drawn: colours, line widths, lettering, and which wall, door and window signs it uses."""

    def __init__(self, rng, ppm, kind):
        u = lambda low, high: float(rng.uniform(low, high))
        pick = lambda options: options[int(rng.integers(len(options)))]
        self.ppm = ppm
        # A pen line of 0.1 to 0.35 mm on a sheet at 1:100 is 0.01 to 0.035 m of the building
        thin = min(4.5, max(0.55, ppm * math.exp(u(math.log(0.007 if kind in ("web", "clean") else 0.012), math.log(0.036)))))
        self.furniture_width = thin * u(0.8, 1.3)
        self.detail_width = max(0.5, thin * u(0.6, 1.0))
        self.wall_width = thin * u(1.1, 2.6)
        self.symbol_width = min(5.0, thin * u(0.9, 1.8))
        black = int(u(0, 60))
        self.wall_ink = (black,) * 3
        light = rng.random()
        shade = black if light < 0.66 else int(u(70, 185))
        self.furniture_ink = (shade,) * 3
        self.text_ink = (int(u(0, 80)),) * 3
        self.symbol_ink = (black,) * 3
        self.tint = None
        if kind in ("web", "clean") and rng.random() < 0.3:
            self.symbol_ink = pick([(200, 60, 20), (30, 30, 200), (40, 130, 30), (180, 40, 160), (30, 120, 220)])
        if kind in ("web", "clean") and rng.random() < 0.18:
            self.tint = tuple(int(value) for value in rng.integers(195, 250, 3))
        if kind in ("web", "clean") and rng.random() < 0.12:
            self.furniture_ink = pick([(150, 90, 40), (60, 100, 150), (120, 120, 60), (90, 60, 130)])
        self.wall = pick(["solid", "solid", "double", "double", "double", "gray", "hatched"])
        self.wall_fill = {"solid": self.wall_ink, "double": None, "gray": (int(u(120, 215)),) * 3, "hatched": None}[self.wall]
        self.door = pick(["leaf", "leaf", "thick", "dashed", "wide"])
        self.window = pick(["two", "three", "one", "frame"])
        self.font = pick(["cad", "cad", "cad", "plain", "sans", "narrow", "mono", "serif"])
        self.bold = rng.random() < 0.2
        self.letter = u(0.13, 0.26) if rng.random() < 0.7 else u(0.26, 0.42)               # room names, metres
        self.dash = (max(3.0, ppm * u(0.06, 0.14)), max(2.0, ppm * u(0.03, 0.08)))


def draw_strokes(canvas, drawing, matrix, look, *, ink, width, fill=PAPER, font=None):
    grown = math.hypot(matrix[0, 0], matrix[1, 0]) / look.ppm
    for row in drawing.strokes:
        points = move(matrix, row["points"])
        if row["kind"] == "text":
            turn = math.degrees(math.atan2(matrix[1, 1], matrix[0, 1])) - 90
            canvas.text(points[0, 0], points[0, 1], row["value"], row["size"] * look.ppm * grown, ink=ink, font=font or look.font,
                        angle=int(round(turn)) % 180 if abs(turn) % 90 > 1 else int(round(turn / 90) * 90) % 180)
            continue
        inside = {"paper": fill, "tint": look.tint or fill, "ink": ink}.get(row["fill"])
        canvas.path(points, closed=row["closed"], ink=ink, width=width * row["weight"], fill=inside,
                    dash=look.dash if row["dash"] else None)


def draw_code(canvas, piece, place, look, turn):
    """The code of a piece, over the part of it that can be seen."""
    middle = 0.0 if piece.cut_front is None else (piece.cut_front - piece.d / 2) / 2
    angle = int(round(turn + piece.angle)) % 360 if piece.code_turns else turn
    angle = (angle + 180) % 360 if 90 < angle <= 270 else angle
    spot, size, lines = move(place, [(0.0, middle)])[0], piece.code_size * look.ppm, piece.code.split("|")
    down = np.array([-math.sin(math.radians(angle)), math.cos(math.radians(angle))]) * size * 1.5
    for index, line in enumerate(lines):
        at = spot + down * (index - (len(lines) - 1) / 2)
        canvas.text(at[0], at[1], line, size, ink=look.text_ink, font=look.font, angle=angle)


def draw_note(canvas, at, value, size, look, turn):
    """A line of text in a box, over whatever is below it."""
    canvas.text(at[0], at[1], value, size, ink=look.text_ink, font=look.font, angle=turn % 360, halo=True)
    high, wide = (side / canvas.zoom for side in text_mask(value, max(5, int(round(size * canvas.zoom))), look.font, turn % 360, False).shape)
    a, b = wide / 2 + size * 0.5, high / 2 + size * 0.5
    canvas.path(np.array([(-a, -b), (a, -b), (a, b), (-a, b)]) + at, closed=True, ink=look.text_ink, width=look.detail_width * 1.3)


def draw_surroundings(canvas, building, matrix, look, rng, margin, turn):
    """Slanted lines over what lies beside the work: a neighbour, a street or a roof, with its name in a box."""
    if margin < 0.7 or rng.random() > 0.3:
        return
    step, shade = float(rng.uniform(0.12, 0.6)), int(rng.uniform(10, 170))
    w, h = building.w, building.h
    for side in SIDES:
        if rng.random() < 0.5:
            continue
        deep = float(rng.uniform(0.5, 1.0)) * min(margin, 3.0)
        a, b = sorted(float(value) for value in rng.choice([0.0, 1.0, float(rng.uniform(0.1, 0.9))], 2, replace=False))
        x0, y0, x1, y1 = {"north": (a * w, -deep, b * w, 0.0), "south": (a * w, h, b * w, h + deep),
                          "west": (-deep, a * h, 0.0, b * h), "east": (w, a * h, w + deep, b * h)}[side]
        for start, end in slanted(x0, y0, x1, y1, step):
            canvas.path(move(matrix, [start, end]), ink=(shade,) * 3, width=look.detail_width)
        if rng.random() < 0.6:
            value = str(rng.choice(["NOT WITHIN SCOPE OF WORK", "AREA BY OTHERS", "ADJACENT TENANT", "NEIGHBOR LOT", "EXISTING BUILDING", "NOT INCLUDED"]))
            level = x1 - x0 > y1 - y0
            draw_note(canvas, move(matrix, [((x0 + x1) / 2, (y0 + y1) / 2)])[0], value, float(rng.uniform(0.14, 0.3)) * look.ppm, look, turn if level else turn + 270)


def draw_walls(canvas, building, matrix, look, rng):
    """Walls as one shape with the openings cut out, so corners and crossings join cleanly."""
    half_in, half_out = building.inner / 2, building.outer / 2
    w, h = building.w, building.h
    blocks = [(0, 0, w, 2 * half_out), (0, h - 2 * half_out, w, h), (0, 0, 2 * half_out, h), (w - 2 * half_out, 0, w, h)]
    for x0, y0, x1, y1 in building.lines:
        blocks.append((x0 - half_in, y0, x1 + half_in, y1) if x0 == x1 else (x0, y0 - half_in, x1, y1 + half_in))
    mask = np.zeros(canvas.pixels.shape[:2], dtype=np.uint8)
    corners = lambda box: move(matrix, [(box[0], box[1]), (box[2], box[1]), (box[2], box[3]), (box[0], box[3])])
    fixed = lambda points: np.round(np.asarray(points) * canvas.zoom * 16).astype(np.int32)
    for box in blocks:
        cv2.fillPoly(mask, [fixed(corners(box))], 255, cv2.LINE_8, 4)
    for row in building.openings:
        reach = building.outer
        box = (row.a, row.at - reach, row.b, row.at + reach) if row.axis == "h" else (row.at - reach, row.a, row.at + reach, row.b)
        cv2.fillPoly(mask, [fixed(corners(box))], 0, cv2.LINE_8, 4)
    outlines, _ = cv2.findContours(mask, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_TC89_L1)
    if look.wall_fill is not None:
        canvas.pixels[mask > 0] = look.wall_fill
    elif look.wall == "hatched":
        step = max(3, int(look.ppm * canvas.zoom * 0.09))
        yy, xx = np.nonzero(mask)
        chosen = (xx + yy) % step < max(1, int(canvas.zoom))
        canvas.pixels[yy[chosen], xx[chosen]] = look.wall_ink
    cv2.drawContours(canvas.pixels, outlines, -1, look.wall_ink, max(1, int(round(look.wall_width * canvas.zoom))), cv2.LINE_AA)
    for x, y, side in building.columns:
        block = [(x - side / 2, y - side / 2), (x + side / 2, y - side / 2), (x + side / 2, y + side / 2), (x - side / 2, y + side / 2)]
        canvas.path(move(matrix, block), closed=True, ink=look.wall_ink, width=look.wall_width, fill=look.wall_ink if look.wall != "hatched" else PAPER)
        if look.wall == "hatched":
            canvas.path(move(matrix, [block[0], block[2]]), ink=look.wall_ink, width=look.wall_width)
            canvas.path(move(matrix, [block[1], block[3]]), ink=look.wall_ink, width=look.wall_width)


def draw_openings(canvas, building, matrix, look):
    for row in building.openings:
        half = (building.outer if row.at < building.outer or row.at > (building.h if row.axis == "h" else building.w) - building.outer else building.inner) / 2
        put = (lambda along, off: (along, row.at + off)) if row.axis == "h" else (lambda along, off: (row.at + off, along))
        line = lambda points, **style: canvas.path(move(matrix, points), **{"ink": look.wall_ink, "width": look.detail_width, **style})
        width = row.b - row.a
        if row.kind == "window":
            offs = {"two": (-half, half), "three": (-half, 0.0, half), "one": (0.0,), "frame": (-half, -half * 0.3, half * 0.3, half)}[look.window]
            for off in offs:
                line([put(row.a, off), put(row.b, off)])
            for along in (row.a, row.b):
                line([put(along, -half), put(along, half)])
        elif row.kind in ("door", "double"):
            leaves = [(row.a, 1, width)] if row.hinge == 0 else [(row.b, -1, width)]
            if row.kind == "double":
                leaves = [(row.a, 1, width / 2), (row.b, -1, width / 2)]
            for hinge, step, leaf in leaves:
                tip = put(hinge, row.inward * leaf)
                if look.door in ("thick", "wide"):
                    t = 0.045
                    line([put(hinge, 0), put(hinge + step * t, 0), put(hinge + step * t, row.inward * leaf), tip], closed=True,
                         fill=look.wall_ink if look.door == "thick" else PAPER)
                else:
                    line([put(hinge, 0), tip], width=look.detail_width * 1.3)
                turn = np.linspace(0, math.pi / 2, 14)
                swing = [put(hinge + step * leaf * math.sin(t), row.inward * leaf * math.cos(t)) for t in turn]
                line(swing, dash=look.dash if look.door == "dashed" else None)
            if look.window == "frame":
                line([put(row.a, -half), put(row.b, -half)], width=look.detail_width * 0.7)
        elif row.kind == "sliding":
            middle = (row.a + row.b) / 2
            line([put(row.a, -0.025), put(middle + 0.05, -0.025), put(middle + 0.05, 0.0), put(row.a, 0.0)], closed=True)
            line([put(middle - 0.05, 0.0), put(row.b, 0.0), put(row.b, 0.025), put(middle - 0.05, 0.025)], closed=True)
        elif row.kind == "folding":
            zigzag = [put(row.a + width * k / 4, row.inward * (0.18 if k % 2 else 0.0)) for k in range(5)]
            line(zigzag)


def draw_hatching(canvas, building, matrix, look, rng, over):
    """Floor tiles, boards and slanted lines, in some rooms or across the whole floor."""
    share = rng.random()
    if share > (0.18 if over else 0.3):
        return
    rooms = building.rooms if rng.random() < 0.3 else [room for room in building.rooms if rng.random() < 0.35]
    kind = "slant" if over else ("tiles", "boards", "slant")[int(rng.integers(3))]
    step = float({"tiles": rng.choice([0.2, 0.3, 0.4, 0.6]), "boards": rng.uniform(0.09, 0.2), "slant": rng.uniform(0.14, 0.9 if over else 0.6)}[kind])
    shade = int(rng.uniform(60, 215)) if not over else int(rng.uniform(20, 150))
    for room in rooms:
        lines = []
        if kind == "slant":
            lines = slanted(room.x0, room.y0, room.x1, room.y1, step)
        else:
            lines += [((room.x0, y), (room.x1, y)) for y in np.arange(room.y0, room.y1, step)]
            if kind == "tiles":
                lines += [((x, room.y0), (x, room.y1)) for x in np.arange(room.x0, room.x1, step)]
        for a, b in lines:
            canvas.path(move(matrix, [a, b]), ink=(shade,) * 3, width=look.detail_width * 0.7)
        if over and rng.random() < 0.2:
            at = move(matrix, [((room.x0 + room.x1) / 2, room.y0 + room.h * float(rng.uniform(0.3, 0.7)))])[0]
            canvas.text(at[0], at[1], str(rng.choice(["NO WORK AT THIS AREA", "NOT INCLUDED", "EXISTING TO REMAIN"])), float(rng.uniform(0.18, 0.45)) * look.ppm,
                        ink=look.text_ink, font=look.font, bold=True)


def symbol_drawing(rng, kind):
    """Electrical signs in the usual shapes, drawn small. They are never furniture."""
    out, r = Drawing(), float(rng.uniform(0.09, 0.17))
    if kind == "light":
        style = int(rng.integers(6))
        out.oval(0, 0, r, r, fill="paper")
        if style in (0, 1):
            k = r * (0.707 if style == 0 else 1.5)
            out.line(-k, -k, k, k)
            out.line(-k, k, k, -k)
        elif style == 2:
            for turn in range(0, 360, 90):
                a = math.radians(turn + 45)
                out.line(r * math.cos(a), r * math.sin(a), r * 1.6 * math.cos(a), r * 1.6 * math.sin(a))
        elif style == 3:
            out.line(-r * 1.5, 0, r * 1.5, 0)
            out.line(0, -r * 1.5, 0, r * 1.5)
        elif style == 4:
            out.oval(0, 0, r * 0.5, r * 0.5, fill="ink")
    elif kind == "tube":
        w, d = float(rng.uniform(0.9, 1.3)), float(rng.choice([0.12, 0.3, 0.6]))
        out.rect(-w / 2, -d / 2, w / 2, d / 2, fill="paper")
        if rng.random() < 0.6:
            out.line(-w / 2, 0, w / 2, 0)
        else:
            out.oval(0, 0, 0.07, 0.07)
    elif kind == "panel_light":
        w, d = ((0.6, 0.6), (1.2, 0.6), (1.2, 0.3), (0.45, 0.45))[int(rng.integers(4))]
        out.rect(-w / 2, -d / 2, w / 2, d / 2, fill="paper" if rng.random() < 0.6 else None)
        style = int(rng.integers(5))
        if style in (0, 1):
            out.line(-w / 2, -d / 2, w / 2, d / 2)
            if style == 0:
                out.line(-w / 2, d / 2, w / 2, -d / 2)
        elif style == 2:
            out.rect(-w * 0.3, -d * 0.3, w * 0.3, d * 0.3)
            out.rect(-w * 0.12, -d * 0.12, w * 0.12, d * 0.12)
        elif style == 3:
            for shift in (-0.17, 0.17):
                out.line(-w / 2, shift * d, w / 2, shift * d)
        else:
            out.path([(-w / 2, -d / 2), (w / 2, -d / 2), (-w / 2, d / 2)], closed=True, fill="ink")
    elif kind == "outlet":
        out.oval(0, 0, r * 0.8, r * 0.8, fill="paper")
        for shift in (-0.03, 0.03) if rng.random() < 0.7 else (0.0,):
            out.line(-r * 1.2, shift, r * 1.2, shift)
        if rng.random() < 0.3:
            out.text(r * 1.9, r, str(rng.choice(["GFCI", "WP", "R", "3"])), 0.1)
    elif kind == "switch":
        out.text(0, 0, str(rng.choice(["S", "S", "S2", "S3", "Sa", "Sb", "$"])), 0.17)
    elif kind == "data":
        out.path([(-r, r * 0.8), (r, r * 0.8), (0, -r * 0.9)], closed=True, fill="ink" if rng.random() < 0.4 else "paper")
    elif kind == "smoke":
        out.rect(-r * 1.1, -r * 1.1, r * 1.1, r * 1.1, fill="paper") if rng.random() < 0.5 else out.oval(0, 0, r * 1.2, r * 1.2, fill="paper")
        out.text(0, 0, str(rng.choice(["SD", "S", "H", "D", "J", "F"])), r * 1.1)
    elif kind == "fan":
        out.oval(0, 0, r * 0.4, r * 0.4)
        blades = int(rng.integers(3, 6))
        for k in range(blades):
            a = 2 * math.pi * k / blades
            c, s = math.cos(a), math.sin(a)
            tip = float(rng.uniform(0.3, 0.6))
            out.path([(0.05 * c, 0.05 * s), (tip * c - 0.07 * s, tip * s + 0.07 * c), (tip * c + 0.07 * s, tip * s - 0.07 * c)], closed=True)
    elif kind == "panel":
        w, d = float(rng.uniform(0.4, 0.7)), float(rng.uniform(0.12, 0.2))
        out.rect(-w / 2, -d / 2, w / 2, d / 2, fill="paper")
        out.path([(-w / 2, -d / 2), (w / 2, -d / 2), (-w / 2, d / 2)], closed=True, fill="ink")
    elif kind == "camera":
        out.rect(-0.1, -0.06, 0.1, 0.06, fill="ink" if rng.random() < 0.5 else "paper")
        out.path([(0.1, -0.03), (0.17, -0.08), (0.17, 0.08), (0.1, 0.03)], closed=True, fill="paper")
        if rng.random() < 0.5:
            out.text(0.0, -0.18, "CCTV", 0.12)
    elif kind == "box":                      # a power box on a desk or in the floor
        k = r * float(rng.uniform(0.7, 1.2))
        out.rect(-k, -k, k, k, fill="paper")
        out.oval(0, 0, k * 0.5, k * 0.5, fill="ink")
    elif kind == "data_box":
        k = r * float(rng.uniform(0.9, 1.5))
        out.rect(-k, -k, k, k, fill="paper")
        out.path([(-k * 0.8, -k * 0.7), (k * 0.8, -k * 0.7), (0, k * 0.8)], closed=True, fill="ink")
    elif kind == "tag":
        size = float(rng.uniform(0.14, 0.26))
        out.oval(0, 0, size, size, fill="paper")
        if rng.random() < 0.4:
            out.line(-size, 0, size, 0)
            out.text(0, -size * 0.45, str(rng.choice(["LP", "WB", "P", "WF", "A"])), size * 0.55)
            out.text(0, size * 0.45, str(int(rng.integers(1, 30))), size * 0.55)
        else:
            out.text(0, 0, str(rng.choice([str(int(rng.integers(1, 40))), "A", "B", "C", "P1", "AC"])), size * 0.8)
    return out


def draw_electrical(canvas, building, matrix, look, rng):
    """Lights in a grid, outlets on the walls, switches by the doors, and the wires between them."""
    busy = float(rng.choice([0.0, 0.4, 1.0, 1.0, 1.6]))
    if not busy:
        return
    turn = math.degrees(math.atan2(matrix[1, 0], matrix[0, 0]))
    scale = look.ppm
    lights = str(rng.choice(["light", "light", "light", "tube", "panel_light"]))
    signs = {kind: symbol_drawing(rng, kind) for kind in ("light", "tube", "panel_light", "outlet", "switch", "data", "smoke", "fan", "panel", "camera", "tag",
                                                         "box", "data_box")}
    grow = float(rng.uniform(1.4, 2.6)) if rng.random() < 0.2 else 1.0       # some sheets draw their signs very large
    solid = {"ink": look.symbol_ink, "width": look.symbol_width}
    wire_dash = look.dash if rng.random() < 0.4 else None
    wire_shape = str(rng.choice(["curve", "curve", "straight", "corner"]))

    def put(kind, x, y, angle=0.0):
        a, k = math.radians(angle), 1.0 if kind in ("tube", "panel_light", "fan") else grow
        local = np.array([[k * math.cos(a), -k * math.sin(a), x], [k * math.sin(a), k * math.cos(a), y]])
        draw_strokes(canvas, signs[kind], join(matrix, local), look, font="cad", **solid)

    def wire(a, b, times=1.0):
        a, b = np.array(a), np.array(b)
        if wire_shape == "curve":
            normal = np.array([a[1] - b[1], b[0] - a[0]]) * float(rng.uniform(-0.3, 0.3))
            t = np.linspace(0, 1, 14)[:, None]
            points = (1 - t) ** 2 * a + 2 * t * (1 - t) * ((a + b) / 2 + normal) + t ** 2 * b
        elif wire_shape == "corner":
            points = np.array([a, (b[0], a[1]), b])
        else:
            points = np.array([a, b])
        canvas.path(move(matrix, points), dash=wire_dash, ink=look.symbol_ink, width=look.symbol_width * times)

    for room in building.rooms:
        if room.kind in ("shaft",) or rng.random() > busy:
            continue
        step = float(rng.uniform(1.8, 3.2))
        columns, rows = max(1, round(room.w / step)), max(1, round(room.h / step))
        spots = [(room.x0 + room.w * (i + 0.5) / columns, room.y0 + room.h * (j + 0.5) / rows) for j in range(rows) for i in range(columns)]
        mode = rng.random()
        if mode < 0.65:
            for previous, spot in zip(spots, spots[1:], strict=False):
                if rng.random() < 0.8:
                    wire(previous, spot)
            for x, y in spots:
                put("fan" if rng.random() < 0.06 else lights, x, y)
        if mode > 0.35:
            last = None
            for _ in range(int(rng.integers(1, 6))):
                side = SIDES[int(rng.integers(4))]
                share = float(rng.uniform(0.08, 0.92))
                x = room.x0 + share * room.w if side in ("north", "south") else (room.x0 + 0.12 if side == "west" else room.x1 - 0.12)
                y = room.y0 + share * room.h if side in ("west", "east") else (room.y0 + 0.12 if side == "north" else room.y1 - 0.12)
                if last is not None and rng.random() < 0.6:
                    wire(last, (x, y))
                put(str(rng.choice(["outlet", "outlet", "outlet", "data", "camera"])), x, y, SIDE_ANGLE[side])
                last = (x, y)
        if rng.random() < 0.3:
            put("smoke", float(rng.uniform(room.x0, room.x1)), float(rng.uniform(room.y0, room.y1)))
        if rng.random() < 0.25:
            x, y = float(rng.uniform(room.x0, room.x1)), float(rng.uniform(room.y0, room.y1))
            put("tag", x, y, -turn)
            wire((x + 0.2, y), spots[0])
        if rng.random() < 0.12:            # a home run: an arrow with its circuit number
            x, y = spots[int(rng.integers(len(spots)))]
            tip = np.array([x + float(rng.uniform(-1.6, 1.6)), y + float(rng.uniform(-1.2, 1.2))])
            wire((x, y), tip)
            canvas.path(move(matrix, [tip + (-0.1, -0.06), tip, tip + (-0.1, 0.06)]), closed=True, fill=look.symbol_ink, **solid)
            put("tag", float(tip[0]) + 0.3, float(tip[1]), -turn)
        if rng.random() < 0.1:
            put("panel", room.x0 + 0.3, room.y0 + 0.12)
    for row in building.openings:
        if row.kind in ("door", "double") and rng.random() < 0.6 * min(1.0, busy):
            off = 0.2 * row.inward
            x, y = (row.b + 0.15, row.at + off) if row.axis == "h" else (row.at + off, row.b + 0.15)
            put("switch", x, y, -turn)
    if rng.random() < 0.34:                # points on the desks, joined by one run
        kinds = [str(value) for value in rng.choice(["data", "outlet", "box", "data_box"], int(rng.integers(1, 4)))]
        code, times, last = str(rng.choice(["", "", "2", "1D", "PB", "2D"])), float(rng.uniform(1.0, 2.8)), None
        for piece in building.pieces:
            if piece.name != "table" or piece.w < 0.8 or rng.random() < 0.06:
                continue
            c, s = math.cos(math.radians(piece.angle)), math.sin(math.radians(piece.angle))
            for index, kind in enumerate(kinds):
                along, across = ((index + 1) / (len(kinds) + 1) - 0.5) * piece.w * 0.8, -piece.d * 0.28
                put(kind, piece.x + c * along - s * across, piece.y + s * along + c * across, piece.angle)
                if code:
                    at = move(matrix, [(piece.x + c * along - s * 0.03, piece.y + s * along + c * 0.03)])[0]
                    canvas.text(at[0], at[1], code, 0.12 * scale, ink=look.symbol_ink, font=look.font, angle=int(round(turn)) % 360)
            spot = (piece.x + s * piece.d * 0.28, piece.y - c * piece.d * 0.28)
            if last is not None and math.dist(last, spot) < 3.0:
                wire(last, spot, times)
            last = spot
    if rng.random() < 0.3:                 # cable runs: one thick line, or several side by side
        for _ in range(int(rng.integers(1, 4))):
            at = np.array([float(rng.uniform(0, building.w)), float(rng.uniform(0, building.h))])
            points = [at]
            for _step in range(int(rng.integers(2, 6))):
                at = at + ((float(rng.uniform(-6, 6)), 0) if len(points) % 2 else (0, float(rng.uniform(-5, 5))))
                points.append(np.clip(at, (0, 0), (building.w, building.h)))
            times, count = (float(rng.uniform(1.6, 5.0)), 1) if rng.random() < 0.65 else (float(rng.uniform(0.8, 1.6)), int(rng.integers(2, 7)))
            gap = float(rng.uniform(0.05, 0.11))
            for index in range(count):
                canvas.path(move(matrix, np.array(points) + gap * index), ink=look.symbol_ink, width=look.symbol_width * times)


def draw_labels(canvas, building, matrix, look, rng, turn):
    """Room names, sizes and grid lines with their round marks."""
    for room in building.rooms:
        if not room.title or rng.random() < 0.12:
            continue
        x, y = (room.x0 + room.x1) / 2 + float(rng.normal(0, 0.12)) * room.w, (room.y0 + room.y1) / 2 + float(rng.normal(0, 0.15)) * room.h
        lines = room.title.split(" ") if len(room.title) * look.letter * 0.8 > room.w and " " in room.title else [room.title]
        if rng.random() < 0.3:
            lines = [*lines, str(rng.choice([f"{room.area:.1f} m²" if look.font not in ("cad", "plain") else f"{room.area:.2f} SQ.M.", f"{room.area * 10.76:.0f} sq ft",
                                             f"{room.w:.2f} x {room.h:.2f}", "FL +0.10", "EXISTING", "(EXISTING)"]))]
        halo = rng.random() < 0.25
        for index, line in enumerate(lines):
            at = move(matrix, [(x, y + (index - (len(lines) - 1) / 2) * look.letter * 1.7)])[0]
            canvas.text(at[0], at[1], line, look.letter * look.ppm, ink=look.text_ink, font=look.font, angle=turn, bold=look.bold, halo=halo)
    if rng.random() < 0.35:
        reach = float(rng.uniform(1.0, 2.0))
        xs = np.linspace(0, building.w, max(2, round(building.w / float(rng.uniform(3, 6)))) + 1)
        ys = np.linspace(0, building.h, max(2, round(building.h / float(rng.uniform(3, 6)))) + 1)
        long_dash = (look.dash[0] * 2.5, look.dash[1])
        through = rng.random() < 0.6
        size = float(rng.uniform(0.22, 0.6))
        for index, x in enumerate(xs):
            canvas.path(move(matrix, [(x, -reach), (x, building.h + 0.4 if through else 0.2)]), ink=look.text_ink, width=look.detail_width, dash=long_dash)
            _bubble(canvas, move(matrix, [(x, -reach - size)])[0], size * look.ppm, chr(65 + index % 26), look, turn)
        for index, y in enumerate(ys):
            canvas.path(move(matrix, [(-reach, y), (building.w + 0.4 if through else 0.2, y)]), ink=look.text_ink, width=look.detail_width, dash=long_dash)
            _bubble(canvas, move(matrix, [(-reach - size, y)])[0], size * look.ppm, str(index + 1), look, turn)


def draw_callouts(canvas, building, matrix, look, rng, turn):
    """Small notes on the plan with a line to what they are about, as on security and wiring sheets."""
    if rng.random() > 0.35:
        return
    large = rng.random() < 0.25
    size = float(rng.uniform(0.15, 0.36) if large else rng.uniform(0.07, 0.15)) * look.ppm
    bold = rng.random() < 0.4
    for _ in range(int(rng.integers(2, 26))):
        spot = move(matrix, [(float(rng.uniform(0, building.w)), float(rng.uniform(0, building.h)))])[0]
        rows = [str(rng.choice(["CCTV", "SCP", "KP", "MD", "WAP", "TO PANEL", "MC", "AC-1"]))] if large else \
            [" ".join(str(word) for word in rng.choice(WORDS, int(rng.integers(1, 5)))) for _ in range(int(rng.integers(1, 5)))]
        for index, row in enumerate(rows):
            canvas.text(spot[0], spot[1] + index * size * 1.6, row, size, ink=look.text_ink, font=look.font, bold=bold, angle=turn)
        if rng.random() < 0.7:
            tip = spot + rng.normal(0, 1.1, 2) * look.ppm
            canvas.path([spot + (0, -size), tip], ink=look.text_ink, width=look.detail_width)
            canvas.path(tip + arc(0, 0, size * 0.35, size * 0.35, 0, 360), closed=True, ink=look.text_ink, fill=look.text_ink)


def _bubble(canvas, at, radius, value, look, turn):
    canvas.path(at + arc(0, 0, radius, radius, 0, 360), closed=True, ink=look.text_ink, width=look.detail_width, fill=PAPER)
    canvas.text(at[0], at[1], value, radius * 0.95, ink=look.text_ink, font=look.font, angle=turn)


def draw_dimensions(canvas, building, matrix, look, rng, turn):
    """One to three rows of measurements outside the walls."""
    unit = str(rng.choice(["mm", "mm", "m", "ft"]))
    mark = str(rng.choice(["slash", "arrow", "dot"]))

    def label(value):
        if unit == "mm":
            return f"{value * 1000:.0f}"
        if unit == "m":
            return f"{value:.2f}"
        inches = round(value / 0.0254)
        return f"{inches // 12}'-{inches % 12}\""

    for side in SIDES:
        if rng.random() < 0.3:
            continue
        level = side in ("north", "south")
        total = building.w if level else building.h
        walls = [(x0, x1) if level else (y0, y1) for x0, y0, x1, y1 in building.lines]
        cuts = sorted({0.0, total, *(start for start, end in walls if start == end)})
        rows = [cuts, [0.0, total]][: int(rng.integers(1, 3))]
        for index, stops in enumerate(rows):
            off = 0.45 + index * 0.45
            line = (lambda t: (t, -off)) if side == "north" else (lambda t: (t, building.h + off)) if side == "south" else \
                (lambda t: (-off, t)) if side == "west" else (lambda t: (building.w + off, t))
            canvas.path(move(matrix, [line(stops[0]), line(stops[-1])]), ink=look.text_ink, width=look.detail_width)
            for stop in stops:
                at = move(matrix, [line(stop)])[0]
                k = 0.07 * look.ppm
                if mark == "slash":
                    canvas.path([at + (-k, k), at + (k, -k)], ink=look.text_ink, width=look.detail_width * 1.6)
                elif mark == "dot":
                    canvas.path(at + arc(0, 0, k * 0.4, k * 0.4, 0, 360), closed=True, ink=look.text_ink, fill=look.text_ink)
                else:
                    canvas.path([at + (-k, -k * 0.5), at, at + (-k, k * 0.5)], ink=look.text_ink, width=look.detail_width)
                reach = (0.0, 0.3) if side in ("north", "west") else (0.0, -0.3)
                ends = [(stop, line(stop)[1] + reach[0]), (stop, line(stop)[1] + reach[1])] if level else [(line(stop)[0] + reach[0], stop), (line(stop)[0] + reach[1], stop)]
                canvas.path(move(matrix, ends), ink=look.text_ink, width=look.detail_width * 0.8)
            for a, b in zip(stops, stops[1:], strict=False):
                if b - a < 0.5:
                    continue
                lift = -0.13
                spot = line((a + b) / 2)
                spot = (spot[0], spot[1] + lift) if level else (spot[0] + lift, spot[1])
                at = move(matrix, [spot])[0]
                canvas.text(at[0], at[1], label(b - a), 0.15 * look.ppm, ink=look.text_ink, font=look.font, angle=turn if level else (turn + 270) % 360)


WORDS = ("PROVIDE CONDUIT AS PER PLAN ALL WORKS SHALL CONFORM WITH THE LATEST EDITION OF CODE VERIFY DIMENSIONS ON SITE "
         "REFER TO DETAIL EXISTING NEW LINE LAYOUT GENERAL NOTES CONTRACTOR SHALL COORDINATE OUTLET MOUNTING HEIGHT PANEL "
         "SCALE SHEET REVISION DATE PROJECT TITLE OWNER LOCATION FLOOR").split()


def draw_sheet_parts(canvas, width, height, look, rng, area):
    """Title block, notes, a list and a plan title, in the space the building leaves free."""
    ink, thin = look.text_ink, look.detail_width
    sentence = lambda count: " ".join(str(word) for word in rng.choice(WORDS, count))
    size = max(7.0, 0.13 * look.ppm)
    x0, y0, x1, y1 = area
    if x1 - x0 > 60 and y1 - y0 > 60:
        canvas.path([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], closed=True, ink=ink, width=thin * 1.5)
        y = y0 + size * 2
        while y < y1 - size * 3:
            kind = rng.random()
            if kind < 0.55:                  # notes
                for _ in range(int(rng.integers(2, 7))):
                    text = sentence(int(rng.integers(2, 6)))
                    limit = max(4, int((x1 - x0 - 2 * size) / (size * 0.95)))
                    text = text[:limit]
                    canvas.text(x0 + size + len(text) * size * 0.45, y, text, size, ink=ink, font=look.font)
                    y += size * 1.9
                    if y > y1 - size * 2:
                        break
            elif kind < 0.8:                 # a table
                rows, columns = int(rng.integers(3, 9)), int(rng.integers(2, 6))
                step = size * 2.1
                bottom = min(y + rows * step, y1 - size)
                for row in np.arange(y, bottom + 1, step):
                    canvas.path([(x0 + size, row), (x1 - size, row)], ink=ink, width=thin)
                    for column in range(columns):
                        if row + step <= bottom + 1 and rng.random() < 0.8:
                            canvas.text(x0 + size + (x1 - x0 - 2 * size) * (column + 0.5) / columns, row + step / 2,
                                        str(rng.choice(["20A", "2P", "3.5", "230", "THHN", "15", "L1", "180", "PVC", "1", "2"])), size * 0.85, ink=ink, font=look.font)
                for column in range(columns + 1):
                    x = x0 + size + (x1 - x0 - 2 * size) * column / columns
                    canvas.path([(x, y), (x, bottom)], ink=ink, width=thin)
                y = bottom + size * 2
            else:                            # a legend of electrical signs
                for _ in range(int(rng.integers(3, 8))):
                    sign = symbol_drawing(rng, str(rng.choice(["light", "outlet", "switch", "data", "smoke", "panel", "tube", "tag"])))
                    draw_strokes(canvas, sign, np.array([[look.ppm, 0, x0 + size * 3.5], [0, look.ppm, y]], dtype=float), look, ink=ink, width=thin, font="cad")
                    text = sentence(2)[: max(3, int((x1 - x0) / size) - 8)]
                    canvas.text(x0 + size * 7 + len(text) * size * 0.45, y, text, size, ink=ink, font=look.font)
                    y += max(size * 2.6, 0.42 * look.ppm)
                    if y > y1 - size * 2:
                        break
            y += size * 1.5
    if rng.random() < 0.6:                   # the name of the plan under the drawing
        title = str(rng.choice(["GROUND FLOOR PLAN", "SECOND FLOOR LIGHTING LAYOUT", "POWER LAYOUT", "FLOOR PLAN", "FURNITURE LAYOUT", "SECURITY SYSTEM LAYOUT", "TYPICAL FLOOR PLAN"]))
        big = size * float(rng.uniform(1.3, 2.2) if rng.random() < 0.55 else rng.uniform(2.2, 6.0))
        big = min(big, max(size * 1.3, width * 0.8 / len(title)))
        x, y = min(width * 0.4, x0 if x0 > width * 0.3 else width * 0.5), height - big * 2.4
        canvas.text(x, y, title, big, ink=ink, font=look.font, bold=True)
        canvas.path([(x - len(title) * big * 0.48, y + big), (x + len(title) * big * 0.48, y + big)], ink=ink, width=thin * 2)
        canvas.text(x, y + big * 1.7, str(rng.choice(["SCALE 1:100 MTS", "SCALE: 1/4\" = 1'-0\"", "SCALE 1:75", "NOT TO SCALE"])), size, ink=ink, font=look.font)
        if rng.random() < 0.4:               # the number of the drawing in a divided circle
            r = big * float(rng.uniform(1.5, 2.3))
            at = np.array([x - len(title) * big * 0.48 - r * 0.8, y + big * 0.6])
            canvas.path(at + arc(0, 0, r, r, 0, 360), closed=True, ink=ink, width=thin * 1.6)
            canvas.path([at - (r, 0), at + (r, 0)], ink=ink, width=thin * 1.3)
            canvas.text(at[0], at[1] - r * 0.45, str(rng.choice(["A", "1", "2", "3", "B"])), r * 0.5, ink=ink, font=look.font)
            canvas.text(at[0], at[1] + r * 0.4, str(rng.choice(["E-2.0", "E-10.0", "A-3", "P-1.1", "ECE-1"])), r * 0.36, ink=ink, font=look.font)
    if rng.random() < 0.2:                   # north arrow
        r = 0.45 * look.ppm
        at = np.array([width - r * 2.2, r * 2.2])
        canvas.path(at + arc(0, 0, r, r, 0, 360), closed=True, ink=ink, width=thin)
        canvas.path([at + (0, -r), at + (r * 0.35, r * 0.6), at + (0, r * 0.3), at + (-r * 0.35, r * 0.6)], closed=True, ink=ink, width=thin, fill=ink)
        canvas.text(at[0], at[1] - r * 1.35, "N", size * 1.2, ink=ink, font=look.font)


def _riser(canvas, box, look, rng):
    """A one-line diagram: panels on every floor, joined by a line, with a meter and a ground sign."""
    x0, y0, x1, y1 = box
    ink, thin, ppm = look.text_ink, look.detail_width, look.ppm
    size = max(6.0, 0.12 * ppm)
    levels = np.linspace(y1 - 0.25 * (y1 - y0), y0 + 0.12 * (y1 - y0), int(rng.integers(2, 6)))
    main = x0 + (x1 - x0) * float(rng.uniform(0.25, 0.6))
    canvas.path([(main, levels[0]), (main, levels[-1])], ink=ink, width=thin * 1.6)
    for index, y in enumerate(levels):
        if rng.random() < 0.6:
            canvas.path([(x0, y + 0.5 * ppm), (x1, y + 0.5 * ppm)], ink=ink, width=thin, dash=look.dash)
        w, h = float(rng.uniform(0.3, 0.9)) * ppm, float(rng.uniform(0.25, 0.6)) * ppm
        side = float(rng.choice([-1, 0, 1])) * w * 0.9
        if side:
            canvas.path([(main, y), (main + side, y)], ink=ink, width=thin * 1.6)
        corners = np.array([(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]) + (main + side, y)
        canvas.path(corners, closed=True, ink=ink, width=thin * 1.5, fill=PAPER, dash=look.dash if rng.random() < 0.15 else None)
        style = rng.random()
        if style < 0.55:
            canvas.text(main + side, y, str(rng.choice(["LP-1", "PP", "MDP", "DP-A", "LP-2F", "ATS", "MCB", "TC"])), size, ink=ink, font=look.font)
        elif style < 0.75:
            canvas.path(corners[[0, 2, 3]], closed=True, ink=ink, width=thin, fill=ink)
        else:
            canvas.path(corners[[0, 2]], ink=ink, width=thin)
        reach = x1 - (main + side + w / 2)
        for step in range(int(rng.integers(0, 4))):
            at = np.array([main + side + w / 2 + reach * float(rng.uniform(0.25, 0.9)), y + (step - 1) * 0.28 * ppm])
            canvas.path([(main + side + w / 2, at[1]), at], ink=ink, width=thin)
            r = float(rng.uniform(0.07, 0.16)) * ppm
            if rng.random() < 0.6:
                canvas.path(at + arc(0, 0, r, r, 0, 360), closed=True, ink=ink, width=thin, fill=PAPER)
            else:
                canvas.path(at + np.array([(-r, -r), (r, -r), (r, r), (-r, r)]), closed=True, ink=ink, width=thin, fill=PAPER)
            if rng.random() < 0.6:
                canvas.text(at[0] + r + size * 3.2, at[1], str(rng.choice(["2-3.5mm2 THHN", "20AT 2P", "15mm PVC", "SPARE", "L.O.", "C.O."])), size * 0.8, ink=ink, font=look.font)
    foot = levels[0] + float(rng.uniform(0.4, 0.8)) * ppm
    canvas.path([(main, levels[0]), (main, foot)], ink=ink, width=thin * 1.6)
    if rng.random() < 0.5:
        r = 0.2 * ppm
        canvas.path(np.array([main, foot]) + arc(0, 0, r, r, 0, 360), closed=True, ink=ink, width=thin * 1.4, fill=PAPER)
        canvas.text(main, foot, str(rng.choice(["M", "KWH", "G", "T"])), size, ink=ink, font=look.font)
    else:
        for step in range(3):
            half = (0.2 - 0.06 * step) * ppm
            canvas.path([(main - half, foot + step * 0.07 * ppm), (main + half, foot + step * 0.07 * ppm)], ink=ink, width=thin * 1.4)


def _elevation(canvas, box, look, rng):
    """The front of a building with its windows, doors and floor heights."""
    x0, y0, x1, y1 = box
    ink, thin, ppm = look.text_ink, look.detail_width, look.ppm
    floors = int(rng.integers(1, 4))
    left, right = x0 + 0.12 * (x1 - x0), x1 - 0.12 * (x1 - x0)
    top, ground = y0 + 0.22 * (y1 - y0), y1 - 0.08 * (y1 - y0)
    canvas.path([(x0, ground), (x1, ground)], ink=ink, width=thin * 2.2)
    canvas.path([(left, ground), (left, top), (right, top), (right, ground)], ink=ink, width=thin * 1.5)
    if rng.random() < 0.5:
        ridge = ((left + right) / 2 if rng.random() < 0.6 else left, y0)
        canvas.path([(left - 0.2 * ppm, top), ridge, (right + 0.2 * ppm, top)], closed=True, ink=ink, width=thin * 1.4)
    high = (ground - top) / floors
    columns = max(2, int((right - left) / (float(rng.uniform(0.9, 1.8)) * ppm)))
    wide = (right - left) / columns
    share, mullions = float(rng.uniform(0.45, 0.8)), int(rng.integers(0, 4))
    door = int(rng.integers(columns))
    for floor in range(floors):
        base = ground - floor * high
        if floor:
            canvas.path([(left, base), (right, base)], ink=ink, width=thin)
        if rng.random() < 0.6:
            canvas.path([(right, base), (x1, base)], ink=ink, width=thin, dash=look.dash)
            canvas.text(x1 - 0.2 * ppm, base - 0.1 * ppm, f"+{floor * 3 + 0.1:.2f}", max(6.0, 0.11 * ppm), ink=ink, font=look.font)
        for column in range(columns):
            middle = left + wide * (column + 0.5)
            a, b = middle - wide * share / 2, middle + wide * share / 2
            low, up = (base, base - 0.72 * high) if not floor and column == door else (base - 0.28 * high, base - 0.75 * high)
            canvas.path([(a, low), (a, up), (b, up), (b, low)], closed=True, ink=ink, width=thin * 1.2)
            for step in range(mullions):
                x = a + (b - a) * (step + 1) / (mullions + 1)
                canvas.path([(x, low), (x, up)], ink=ink, width=thin)
            if rng.random() < 0.4:
                canvas.path([(a, (low + up) / 2), (b, (low + up) / 2)], ink=ink, width=thin)
            if mullions == 0 and rng.random() < 0.3:
                canvas.path([(a, low), (b, up)], ink=ink, width=thin)


def _detail(canvas, box, look, rng):
    """An enlarged part: a panel board, a box or a fitting, with measurements and notes."""
    x0, y0, x1, y1 = box
    ink, thin, ppm = look.text_ink, look.detail_width, look.ppm
    size = max(6.0, 0.12 * ppm)
    w, h = (x1 - x0) * float(rng.uniform(0.3, 0.6)), (y1 - y0) * float(rng.uniform(0.45, 0.85))
    at = np.array([x0 + w / 2 + 0.1 * (x1 - x0), (y0 + y1) / 2])
    frame = lambda cx, cy, a, b: np.array([(-a / 2, -b / 2), (a / 2, -b / 2), (a / 2, b / 2), (-a / 2, b / 2)]) + at + (cx, cy)
    canvas.path(frame(0, 0, w, h), closed=True, ink=ink, width=thin * 1.8)
    style = rng.random()
    if style < 0.4:                      # breakers in two columns
        canvas.path(frame(0, 0, w * 0.88, h * 0.9), closed=True, ink=ink, width=thin)
        rows = int(rng.integers(3, 9))
        for row in range(rows):
            for side in (-1, 1):
                canvas.path(frame(side * w * 0.2, (row - (rows - 1) / 2) * h * 0.8 / rows, w * 0.3, h * 0.62 / rows), closed=True, ink=ink, width=thin)
        canvas.path([at + (0, -h * 0.42), at + (0, h * 0.42)], ink=ink, width=thin * 1.6)
    elif style < 0.7:                    # a round fitting seen from below and from the side
        r = min(w, h) * 0.38
        for share in (1.0, float(rng.uniform(0.4, 0.8))):
            canvas.path(at + arc(0, 0, r * share, r * share, 0, 360), closed=True, ink=ink, width=thin)
        canvas.path([at + (-r * 1.2, 0), at + (r * 1.2, 0)], ink=ink, width=thin, dash=look.dash)
        canvas.path([at + (0, -r * 1.2), at + (0, r * 1.2)], ink=ink, width=thin, dash=look.dash)
    else:                                # layers with hatching
        layers = int(rng.integers(2, 5))
        for layer in range(1, layers):
            y = -h / 2 + h * layer / layers
            canvas.path([at + (-w / 2, y), at + (w / 2, y)], ink=ink, width=thin * 1.3)
        for step in np.arange(-w / 2, w / 2 - h / layers, 0.12 * ppm):
            canvas.path([at + (step, h / 2), at + (step + h / layers, h / 2 - h / layers)], ink=ink, width=thin * 0.8)
        a = float(rng.uniform(0.15, 0.3)) * w
        canvas.path(frame(0, -h * 0.1, a, h * 0.5), closed=True, ink=ink, width=thin * 1.5, fill=PAPER)
    canvas.path([at + (-w / 2, h / 2 + size), at + (w / 2, h / 2 + size)], ink=ink, width=thin)
    canvas.text(at[0], at[1] + h / 2 + size * 1.9, str(int(rng.integers(8, 90)) * 10), size, ink=ink, font=look.font)
    for step in range(int(rng.integers(1, 5))):
        tip = at + (float(rng.uniform(0.1, 0.5)) * w, float(rng.uniform(-0.45, 0.45)) * h)
        end = np.array([at[0] + w / 2 + 0.3 * ppm, tip[1] + float(rng.uniform(-0.3, 0.3)) * ppm])
        words = " ".join(str(word) for word in rng.choice(WORDS, int(rng.integers(1, 4))))
        canvas.path([tip, end, end + (0.15 * ppm, 0)], ink=ink, width=thin)
        canvas.text(end[0] + 0.2 * ppm + len(words) * size * 0.42, end[1], words, size, ink=ink, font=look.font)


def _picture(canvas, box, look, rng):
    """A gray picture of the finished building, or a small street map."""
    x0, y0, x1, y1 = box
    corners = np.array([(x0, y0), (x1, y0), (x1, y1), (x0, y1)])
    if rng.random() < 0.6:
        canvas.path(corners, closed=True, ink=look.text_ink, width=look.detail_width, fill=(int(rng.integers(150, 235)),) * 3)
        for _ in range(int(rng.integers(6, 18))):
            middle = np.array([rng.uniform(x0, x1), rng.uniform(y0 + 0.25 * (y1 - y0), y1)])
            half = np.array([x1 - x0, y1 - y0]) * rng.uniform(0.04, 0.28, 2)
            shape = np.clip(middle + np.array([(-1, -1), (1, -1), (1, 1), (-1, 1)]) * half + rng.normal(0, 0.12, (4, 2)) * half, (x0, y0), (x1, y1))
            canvas.path(shape, closed=True, ink=(int(rng.integers(20, 120)),) * 3, width=look.detail_width, fill=(int(rng.integers(40, 235)),) * 3)
        return
    canvas.path(corners, closed=True, ink=look.text_ink, width=look.detail_width)
    for _ in range(int(rng.integers(3, 8))):
        level = rng.random() < 0.5
        share = np.array([rng.random(), rng.random()])
        for off in (0.0, float(rng.uniform(0.02, 0.06))):
            ends = [(x0, y0 + (y1 - y0) * min(1, share[0] + off)), (x1, y0 + (y1 - y0) * min(1, share[1] + off))] if level else \
                [(x0 + (x1 - x0) * min(1, share[0] + off), y0), (x0 + (x1 - x0) * min(1, share[1] + off), y1)]
            canvas.path(ends, ink=look.text_ink, width=look.detail_width)


def _stamp(canvas, box, look, rng):
    """Round seals, signatures and a small logo."""
    x0, y0, x1, y1 = box
    ink = look.text_ink if rng.random() < 0.6 else tuple(int(value) for value in rng.integers(20, 160, 3))
    for _ in range(int(rng.integers(1, 4))):
        at, r = np.array([rng.uniform(x0, x1), rng.uniform(y0, y1)]), float(rng.uniform(0.3, 0.75)) * look.ppm
        for share in (1.0, 0.72):
            canvas.path(at + arc(0, 0, r * share, r * share, 0, 360), closed=True, ink=ink, width=look.detail_width)
        canvas.text(at[0], at[1], str(rng.choice(["PEE", "UAP", "SEAL", "VED"])), r * 0.4, ink=ink, font=look.font)
    for _ in range(int(rng.integers(0, 3))):
        steps = np.cumsum(rng.normal(0, 0.16 * look.ppm, (9, 2)), axis=0) + (rng.uniform(x0, x1), rng.uniform(y0, y1))
        canvas.path(steps, ink=(150, 60, 30) if rng.random() < 0.5 else look.text_ink, width=look.detail_width * 1.5)


def draw_other_drawings(canvas, area, look, rng):
    """What else stands on a sheet beside the plan: diagrams, elevations, details, pictures and seals. None is furniture."""
    x0, y0, x1, y1 = area
    x = x0
    while x1 - x > 1.6 * look.ppm:
        wide = min(x1 - x, float(rng.uniform(2.2, 7.0)) * look.ppm)
        box = (x + 0.08 * wide, y0 + 0.06 * (y1 - y0), x + 0.92 * wide, y1 - 0.2 * (y1 - y0))
        part = (_riser, _elevation, _detail, _picture, _stamp)[int(rng.choice(5, p=(0.28, 0.24, 0.3, 0.12, 0.06)))]
        part(canvas, box, look, rng)
        if rng.random() < 0.65:
            title = str(rng.choice(["RISER DIAGRAM", "FRONT ELEVATION", "DETAIL A", "ONE LINE DIAGRAM", "SECTION X-X", "PANEL DETAIL", "VICINITY MAP", "MOUNTING DETAIL"]))
            canvas.text(x + wide / 2, y1 - 0.09 * (y1 - y0), title, max(7.0, 0.16 * look.ppm), ink=look.text_ink, font=look.font, bold=True)
        x += wide


def draw_handwriting(canvas, width, height, look, rng, spots=()):
    """Numbers, rings and strokes with a pen. On some sheets most pieces (``spots``) have a note beside or over them."""
    ink = tuple(int(value) for value in rng.integers(0, 90, 3)) if rng.random() < 0.6 else (150, 40, 30)
    busy = len(spots) > 0 and rng.random() < 0.4
    pen = max(1.2, look.ppm * float(rng.uniform(0.015, 0.06 if busy else 0.035)))
    face, letter = str(rng.choice(["script", "cad", "plain"])), str(rng.choice(["D", "V", "A", "", "CR", "#", "V-"]))
    for _ in range(int(rng.integers(12, 70)) if busy else int(rng.integers(1, 14))):
        x, y = float(rng.uniform(0.1, 0.9)) * width, float(rng.uniform(0.1, 0.9)) * height
        if busy and rng.random() < 0.85:
            x, y = np.asarray(spots[int(rng.integers(len(spots)))]) + rng.normal(0, 0.4, 2) * look.ppm
        size = look.ppm * float(rng.uniform(0.18, 0.45))
        kind = rng.random()
        if kind < (0.8 if busy else 0.6):
            canvas.text(x, y, letter + str(int(rng.integers(1, 60))), size, ink=ink, font=face, angle=int(rng.integers(-12, 13)) % 360, bold=True)
        elif kind < 0.9:
            wide = size * float(rng.uniform(0.8, 1.6))
            canvas.path(np.array([x, y]) + arc(0, 0, wide, size, 0, 350) + rng.normal(0, size * 0.03, (38, 2)), ink=ink, width=pen)
            if rng.random() < 0.6:
                canvas.text(x, y, str(int(rng.integers(1, 30))), size * 0.9, ink=ink, font=face, bold=True)
        else:
            steps = np.cumsum(rng.normal(0, size * 0.8, (6, 2)), axis=0)
            canvas.path(np.array([x, y]) + steps, ink=ink, width=pen)


# ---------------------------------------------------------------- paper and camera


@lru_cache(maxsize=1)
def _noise_sheet():
    return np.random.default_rng(20261231).standard_normal((1024, 1024)).astype(np.float32)


def _noise(rng, height, width):
    sheet = np.roll(_noise_sheet(), (int(rng.integers(1024)), int(rng.integers(1024))), axis=(0, 1))
    if rng.random() < 0.5:
        sheet = sheet.T
    return np.tile(sheet, (height // 1024 + 1, width // 1024 + 1))[:height, :width]


def _soft_field(rng, height, width, cells, low, high):
    grid = rng.uniform(low, high, (cells, max(2, int(cells * width / height)))).astype(np.float32)
    return cv2.resize(grid, (width, height), interpolation=cv2.INTER_CUBIC)


def bend(rng, image, groups, strength):
    """A small turn, a slanted camera and a wavy sheet. ``groups`` are point arrays that move with the picture."""
    height, width = image.shape[:2]
    turn = math.radians(float(rng.normal(0, 1.6 * strength)))
    c, s = math.cos(turn), math.sin(turn)
    corners = np.array([(0, 0), (width, 0), (width, height), (0, height)], dtype=np.float32)
    centre = np.array([width / 2, height / 2])
    goal = (corners - centre) @ np.array([[c, s], [-s, c]]) + centre
    goal = (goal + rng.uniform(-0.018, 0.018, (4, 2)) * strength * np.array([width, height])).astype(np.float32)
    goal -= goal.min(axis=0)
    out_w, out_h = (int(value) + 1 for value in goal.max(axis=0))
    matrix = cv2.getPerspectiveTransform(corners, goal)
    back = np.linalg.inv(matrix)
    xx, yy = np.meshgrid(np.arange(out_w, dtype=np.float32), np.arange(out_h, dtype=np.float32))
    waves = []
    for _ in range(2):
        waves.append((float(rng.uniform(0, 3.0)) * strength, float(rng.uniform(0.6, 2.2)) * 2 * math.pi / max(out_w, out_h), float(rng.uniform(0, 6.3)),
                      int(rng.integers(2))))

    def shift(x, y):
        dx = dy = 0.0
        for size, pace, phase, along in waves:
            if along:
                dy = dy + size * np.sin(pace * x + phase)
            else:
                dx = dx + size * np.sin(pace * y + phase)
        return dx, dy

    dx, dy = shift(xx, yy)
    down = back[2, 0] * xx + back[2, 1] * yy + back[2, 2]
    map_x = ((back[0, 0] * xx + back[0, 1] * yy + back[0, 2]) / down + dx).astype(np.float32)
    map_y = ((back[1, 0] * xx + back[1, 1] * yy + back[1, 2]) / down + dy).astype(np.float32)
    table = tuple(int(value) for value in rng.integers(40, 235, 3)) if rng.random() < 0.4 else PAPER
    result = cv2.remap(image, map_x, map_y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=table)

    def forward(points):
        project = lambda p: cv2.perspectiveTransform(np.asarray(p, dtype=np.float64)[None], matrix)[0]
        first = project(points)
        dx, dy = shift(first[:, 0], first[:, 1])
        return project(np.asarray(points) - np.stack([dx + 0.0 * first[:, 0], dy + 0.0 * first[:, 1]], axis=1))

    return result, [forward(points) for points in groups]


def add_specks(rng, work, ink):
    """Small dark marks all over the paper, as a scanning app leaves them when it hardens a grainy picture."""
    height, width = work.shape[:2]
    soft = cv2.GaussianBlur(_noise(rng, height, width), (0, 0), float(rng.uniform(0.7, 1.3)))
    cover = np.clip((soft / soft.std() - float(rng.uniform(1.9, 2.9))) * 2.0, 0, 1) * float(rng.uniform(0.35, 0.95))
    colour = np.clip(ink + rng.uniform(-0.2, 0.35, 3).astype(np.float32), 0, 1)
    work *= (1 - cover)[..., None]
    work += cover[..., None] * colour


def app_stamp(rng, image):
    """The pale line with a small mark that a scanning app puts at the foot of a page. The names are made up."""
    height, width = image.shape[:2]
    size = max(9, int(width * float(rng.uniform(0.016, 0.045))))
    value = str(rng.choice(["Scanned with PageLens", "Scanned by DocuCam", "Created with ScanDesk", "Scanned with QuickSheet"]))
    mask = text_mask(value, size, "sans", 0, bool(rng.random() < 0.4)).astype(np.float32) / 255
    side = int(size * 1.9)
    mark = np.zeros((max(side, mask.shape[0]), side + size // 2 + mask.shape[1]), dtype=np.float32)
    cv2.rectangle(mark, (1, 1), (side - 2, side - 2), 1.0, -1)
    letters = text_mask(value.split(" ")[-1][:2].upper(), int(size * 0.8), "sans", 0, True)[:side, :side].astype(np.float32) / 255
    top, left = (side - letters.shape[0]) // 2, (side - letters.shape[1]) // 2
    mark[top:top + letters.shape[0], left:left + letters.shape[1]] -= letters
    down = (mark.shape[0] - mask.shape[0]) // 2
    mark[down:down + mask.shape[0], side + size // 2:] = mask
    mark = mark[:height, :width]
    x, y = int(float(rng.uniform(0.0, 0.6)) * max(0, width - mark.shape[1])), max(0, height - mark.shape[0] - int(size * float(rng.uniform(0.3, 1.6))))
    part = image[y:y + mark.shape[0], x:x + mark.shape[1]]
    cover = np.clip(mark, 0, 1)[..., None] * float(rng.uniform(0.4, 0.85))
    part[:] = (part * (1 - cover) + float(rng.uniform(110, 200)) * cover).astype(np.uint8)


def age(rng, image, kind):
    """Make a clean drawing look printed, scanned, sent or photographed."""
    height, width = image.shape[:2]
    work = image.astype(np.float32) / 255
    if kind in ("photo", "app"):
        ink = np.array([(0.42, 0.14, 0.26), (0.45, 0.2, 0.16), (0.1, 0.1, 0.1), (0.35, 0.12, 0.3), (0.15, 0.15, 0.15)][int(rng.integers(5))], dtype=np.float32)
        ink = np.clip(ink + rng.uniform(-0.05, 0.08, 3).astype(np.float32), 0, 1)
        if rng.random() < 0.85:                # blueprints and copies print everything in one colour
            gray = work.mean(axis=2, keepdims=True)
            work = ink + (1 - ink) * gray
    if kind != "clean":
        tint = rng.uniform(0.86, 1.0, 3).astype(np.float32) if rng.random() < 0.6 else np.ones(3, dtype=np.float32)
        work = work * tint
    sigma = {"clean": 0.0, "web": rng.uniform(0, 0.6), "scan": rng.uniform(0.2, 0.9), "photo": rng.uniform(0.4, 1.3), "app": rng.uniform(0.4, 1.1)}[kind]
    if sigma > 0.25:
        work = cv2.GaussianBlur(work, (0, 0), float(sigma))
    light = np.ones((height, width), dtype=np.float32)
    if kind in ("photo", "app", "scan"):
        light *= _soft_field(rng, height, width, int(rng.integers(2, 5)), 0.78 if kind != "scan" else 0.93, 1.04)
    if kind in ("photo", "app"):
        light *= _soft_field(rng, height, width, int(rng.integers(14, 40)), float(rng.uniform(0.95, 1.0)), 1.02)
        xx, yy = np.meshgrid(np.arange(width, dtype=np.float32), np.arange(height, dtype=np.float32))
        for _ in range(int(rng.integers(0, 6))):   # folds: one side catches the light, the other is dark
            flat = rng.random() < 0.7
            a = math.radians(float(rng.normal(0, 3)) + (90 if rng.random() < 0.5 else 0)) if flat else float(rng.uniform(0, math.pi))
            away = (xx - width * float(rng.uniform(0.1, 0.9))) * math.cos(a) + (yy - height * float(rng.uniform(0.1, 0.9))) * math.sin(a)
            wide = float(rng.uniform(4, 40))
            light *= 1 - float(rng.uniform(0.04, 0.24)) * np.exp(-np.abs(away) / wide) * np.where(away > 0, 1.0, -0.35)
        if rng.random() < 0.35:                    # the shadow of a hand or a phone
            a = float(rng.uniform(0, 2 * math.pi))
            away = (xx - width * float(rng.uniform(0.2, 0.8))) * math.cos(a) + (yy - height * float(rng.uniform(0.2, 0.8))) * math.sin(a)
            light *= 1 - float(rng.uniform(0.08, 0.35)) / (1 + np.exp(np.clip(-away / float(rng.uniform(15, 120)), -50, 50)))
    work *= light[..., None]
    grain = {"clean": 0.0, "web": rng.uniform(0, 0.01), "scan": rng.uniform(0.005, 0.03), "photo": rng.uniform(0.01, 0.045), "app": rng.uniform(0.015, 0.075)}[kind]
    if grain > 0.004:
        noise = _noise(rng, height, width)
        if rng.random() < 0.6:
            noise = cv2.GaussianBlur(noise, (0, 0), float(rng.uniform(0.5, 0.9))) * 2.0
        work += (noise * float(grain))[..., None]
        if kind in ("photo", "app") and rng.random() < 0.45:                        # colour noise of a phone camera
            for channel in range(3):
                work[..., channel] += _noise(rng, height, width) * float(grain * rng.uniform(0.3, 1.0))
    if kind == "app":                              # a scan app cleans the paper and hardens the lines, and leaves specks
        soft = cv2.GaussianBlur(work, (0, 0), 1.6)
        work = work + (work - soft) * float(rng.uniform(0.8, 2.6))
        local = cv2.resize(cv2.blur(cv2.resize(work.mean(axis=2), (width // 8 + 1, height // 8 + 1), interpolation=cv2.INTER_AREA), (15, 15)), (width, height))
        low = float(rng.uniform(0.28, 0.62))
        high = min(0.96, low + float(rng.uniform(0.2, 0.6)))
        level = (work / np.maximum(local, 0.3)[..., None] - low) / (high - low)
        ink_part = np.clip(1 - level, 0, 1)
        work = 1 - ink_part * (1 - ink * 0.9)
        work *= rng.uniform(0.94, 1.0, 3).astype(np.float32)
        if rng.random() < 0.5:
            add_specks(rng, work, ink)
    elif rng.random() < 0.3:
        work = (work - 0.5) * float(rng.uniform(0.7, 1.25)) + float(rng.uniform(0.44, 0.56))
    result = (np.clip(work, 0, 1) * 255).astype(np.uint8)
    if kind == "scan" and rng.random() < 0.15:     # an old copy: only black and white
        gray = result.mean(axis=2)
        result = np.repeat(np.where(gray < float(rng.uniform(120, 190)), 0, 255).astype(np.uint8)[..., None], 3, axis=2)
    if kind != "clean" or rng.random() < 0.3:
        quality = int(rng.integers(25, 96)) if kind in ("web", "photo", "app") else int(rng.integers(55, 96))
        result = cv2.imdecode(cv2.imencode(".jpg", result, [cv2.IMWRITE_JPEG_QUALITY, quality])[1], cv2.IMREAD_COLOR)
    return result


# ---------------------------------------------------------------- one page


@dataclass
class Page:
    image: np.ndarray            # BGR
    pixels_per_meter: float      # of the picture; a phone picture is only close to it
    labels: list                 # {name, style, box, back, front} in pixels; back and front are None without a direction
    kind: str
    seed: int
    home: bool


KINDS = ("clean", "web", "scan", "photo", "app")
KIND_SHARES = (0.17, 0.2, 0.15, 0.24, 0.24)


def make_page(seed, *, kept_apart=False, furnished=True, kind=None, home=None):
    """Draw one page. ``kept_apart`` uses only the drawing styles that training never sees."""
    rng = np.random.default_rng([20261231, int(seed), int(kept_apart)])
    kind = kind or str(rng.choice(KINDS, p=KIND_SHARES))
    if kind not in KINDS:
        raise ValueError(f"unknown page kind: {kind}")
    home = bool(rng.random() < 0.5) if home is None else home
    count = 2 if rng.random() < 0.12 else 1
    buildings = [make_building(rng, home=home, kept_apart=kept_apart, furnished=furnished) for _ in range(count)]
    margin = float(rng.uniform(0.4, 2.8))
    side_block = float(rng.uniform(2.5, 5.0)) if rng.random() < 0.45 and kind != "web" else 0.0
    foot = float(rng.uniform(2.0, 5.5)) if rng.random() < 0.3 and kind != "web" else 0.0      # a strip with other drawings
    title_space = float(rng.uniform(0.6, 2.6)) if rng.random() < 0.3 else 0.0
    turned = float(rng.uniform(-40, 40)) if rng.random() < 0.05 else 0.0
    spans = [(b.w * abs(math.cos(math.radians(turned))) + b.h * abs(math.sin(math.radians(turned))),
              b.w * abs(math.sin(math.radians(turned))) + b.h * abs(math.cos(math.radians(turned)))) for b in buildings]
    wide = sum(w for w, _h in spans) + margin * (len(spans) + 1) + side_block
    tall = max(h for _w, h in spans) + 2 * margin + float(rng.uniform(0, 1.5)) + foot + title_space
    longest = max(wide, tall)
    if kind == "web":
        ppm = float(rng.uniform(560, 1500)) / longest
    elif kind == "clean":
        ppm = float(rng.uniform(60, 190))
    else:
        ppm = float(rng.uniform(58, 125))
    ppm = float(np.clip(ppm, 27, LONGEST_PAGE / longest))
    width, height = int(wide * ppm), int(tall * ppm)
    zoom = 2 if max(width, height) <= 2700 else 1
    look = Look(rng, ppm, kind)
    canvas = Canvas(width, height, zoom)
    labels, groups = [], []
    left = margin
    for building, (span_w, span_h) in zip(buildings, spans, strict=True):
        a = math.radians(turned)
        c, s = math.cos(a) * ppm, math.sin(a) * ppm
        middle = np.array([(left + span_w / 2) * ppm, (margin + span_h / 2) * ppm])
        matrix = np.array([[c, -s, 0.0], [s, c, 0.0]])
        matrix[:, 2] = middle - matrix[:, :2] @ np.array([building.w / 2, building.h / 2])
        left += span_w + margin
        text_turn = int(round(turned)) % 360
        if count == 1:
            draw_surroundings(canvas, building, matrix, look, rng, margin, text_turn)
        draw_hatching(canvas, building, matrix, look, rng, over=False)
        if rng.random() < 0.75 and margin > 1.0:
            draw_dimensions(canvas, building, matrix, look, rng, text_turn)
        draw_walls(canvas, building, matrix, look, rng)
        draw_openings(canvas, building, matrix, look)
        for piece in building.pieces:
            place = join(matrix, piece.matrix())
            draw_strokes(canvas, piece.drawing, place, look, ink=look.furniture_ink, width=look.furniture_width, fill=look.tint or PAPER)
            if piece.code:
                draw_code(canvas, piece, place, look, text_turn)
            if piece.name is None:
                continue
            points = move(place, shapes.visible_points(piece.drawing, cut_front=piece.cut_front))
            edge = piece.d / 2 if piece.cut_front is None else piece.cut_front
            known = shapes.has_direction(piece.name, piece.style)
            ends = move(place, [(0, -piece.d / 2), (0, edge)])
            labels.append({"name": piece.name, "style": piece.style, "known": known})
            groups.append(np.concatenate([ends, points]))
        draw_hatching(canvas, building, matrix, look, rng, over=True)
        draw_labels(canvas, building, matrix, look, rng, text_turn)
        draw_callouts(canvas, building, matrix, look, rng, text_turn)
        draw_electrical(canvas, building, matrix, look, rng)
    if foot:
        draw_other_drawings(canvas, (6, height - foot * ppm, width - side_block * ppm - 6, height - 6), look, rng)
    free = (width - side_block * ppm + 4, margin * 0.5 * ppm, width - 6, height - margin * 0.5 * ppm)
    draw_sheet_parts(canvas, width, height, look, rng, free if side_block else (0, 0, 0, 0))
    if kind in ("photo", "app", "scan") and rng.random() < 0.4:
        draw_handwriting(canvas, width, height, look, rng, [points[2:].mean(axis=0) for points in groups])
    image = canvas.finish(width, height)
    del canvas
    strength = {"clean": 0.0, "web": 0.0, "scan": 0.5, "photo": 1.0, "app": 1.0}[kind]
    if strength and groups:
        image, groups = bend(rng, image, groups, strength)
    turns = int(rng.integers(1, 4)) if rng.random() < 0.22 else 0
    for _ in range(turns):                         # sheets are often read from the side or upside down
        high = image.shape[0]
        image = np.ascontiguousarray(np.rot90(image, k=-1))
        groups = [np.stack([high - points[:, 1], points[:, 0]], axis=1) for points in groups]
    image = age(rng, image, kind)
    if rng.random() < {"app": 0.3, "photo": 0.12, "scan": 0.12}.get(kind, 0.0):
        app_stamp(rng, image)
    high, long = image.shape[:2]
    result = []
    for row, points in zip(labels, groups, strict=True):
        x0, y0 = points[2:].min(axis=0)
        x1, y1 = points[2:].max(axis=0)
        if x1 <= 0 or y1 <= 0 or x0 >= long or y0 >= high or x1 - x0 < 1 or y1 - y0 < 1:
            continue
        result.append({"name": row["name"], "style": row["style"],
                       "box": [round(float(value), 2) for value in (max(x0, 0), max(y0, 0), min(x1, long), min(y1, high))],
                       "back": [round(float(value), 2) for value in points[0]] if row["known"] else None,
                       "front": [round(float(value), 2) for value in points[1]] if row["known"] else None})
    return Page(image, ppm, result, kind, int(seed), home)

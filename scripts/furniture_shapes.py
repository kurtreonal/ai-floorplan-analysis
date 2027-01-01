"""Furniture as floor plans draw it: our own drawings, in metres, for made-up training pages.

Every shape here is drawn by this file from plain lines, arcs and circles. Nothing is
traced or copied from a drawing, a block library or a dataset, so the made-up pages
have no licence question and every label is known exactly.

A piece is centred on (0, 0). Its back is the edge at -y (the side that stands against
a wall) and its front is at +y, as in an image whose y axis points down.

``STYLES`` lists the drawing styles training may use. ``KEPT_APART_STYLES`` lists the
styles that only the frozen test pages use, so the test shows what happens with a
drawing style the detector never saw.
"""
from __future__ import annotations

import math

import numpy as np

# The detector's classes: things that look different on a plan. A table with its chairs is
# not a class; furniture_detector.py puts tables and chairs together afterwards.
CLASSES = (
    "bed_single", "bed_double", "sofa", "sofa_corner", "armchair", "chair", "table", "table_round",
    "storage", "toilet", "wash_basin", "kitchen_sink", "stove", "fridge", "shower", "bathtub",
    "washing_machine", "plant",
)
CLASS_INDEX = {name: index for index, name in enumerate(CLASSES)}

STYLES = {
    "bed_single": ("fold", "plain", "frame", "wave", "diagonal", "boxed"),
    "bed_double": ("fold", "plain", "frame", "wave", "diagonal", "boxed"),
    "sofa": ("cushions", "lines", "double", "pillows", "soft"),
    "sofa_corner": ("cushions", "lines"),
    "armchair": ("cushions", "lines", "double", "soft", "tub"),
    "chair": ("square", "rounded", "taper", "arms", "office", "tablet", "circle_back", "stool", "half",
              "striped", "bars", "simple", "pads", "band", "person"),
    "table": ("plain", "border", "rounded", "desk", "glass", "boat", "oval", "wood", "split", "drawer_unit"),
    "table_round": ("plain", "ring", "glass", "octagon"),
    "storage": ("diagonal", "cross", "hangers", "doors", "shelves"),
    "toilet": ("tank_egg", "tank_oval", "one_piece", "wall_hung", "square_bowl", "button", "neck"),
    "wash_basin": ("rect_oval", "oval", "pedestal", "corner", "vessel", "rect", "notch", "dark_corners", "knobs"),
    "kitchen_sink": ("single", "double", "drainer", "one_half", "bare"),
    "stove": ("four", "four_rings", "four_cross", "knobs", "two", "five"),
    "fridge": ("door", "text", "diagonal", "double", "cross"),
    "shower": ("cross", "tray", "quadrant", "neo", "head"),
    "bathtub": ("round_end", "oval", "double"),
    "washing_machine": ("drum", "panel", "text", "double_ring"),
    "plant": ("leaves", "star", "cloud", "pot"),
}
KEPT_APART_STYLES = {
    "bed_single": ("round_pillow", "band"),
    "bed_double": ("round_pillow", "band"),
    "sofa": ("armless", "bolster"),
    "sofa_corner": ("soft",),
    "armchair": ("bolster", "swivel"),
    "chair": ("spokes", "bucket", "tablet_round", "star_base"),
    "table": ("racetrack", "pedestal"),
    "table_round": ("ring_dot",),
    "storage": ("rod_dashed", "drawers", "vee"),
    "toilet": ("taper", "rings"),
    "wash_basin": ("trough", "half_round"),
    "kitchen_sink": ("round_bowls", "slopes"),
    "stove": ("grates", "mixed"),
    "fridge": ("star", "swing"),
    "shower": ("tiles", "slope"),
    "bathtub": ("corner", "freestanding"),
    "washing_machine": ("door_arc", "toploader"),
    "plant": ("palm", "dots"),
}

# A cabinet with lines from corner to corner is one unit, and a row of them is several pieces.
# The other styles draw one long cabinet with several doors.
ONE_UNIT_STYLES = ("diagonal", "cross", "vee", "drawers")

# Drawn on made-up pages without a label: other things found on plans, and pieces that cannot
# be told from a plain rectangle (a night table, a TV bench, a counter, a bench, a rug).
UNLABELLED = ("night_table", "tv_bench", "counter", "bench", "rug", "urinal", "lamp", "partition",
              "whiteboard", "car", "machine_box", "void_cross", "tank")


class Drawing:
    """An ordered list of strokes in metres. Later strokes cover earlier ones where they are filled."""

    def __init__(self):
        self.strokes = []

    def path(self, points, *, closed=False, fill=None, weight=1.0, dash=False, loose=False):
        """``fill``: None, "paper" (hides what is below), "tint" (light colour) or "ink".

        A ``loose`` stroke, such as an open door, does not count towards the box of the piece.
        """
        points = np.asarray(points, dtype=np.float64)
        if points.ndim != 2 or points.shape[1] != 2 or len(points) < 2:
            raise ValueError("a stroke needs at least two points")
        self.strokes.append({"kind": "path", "points": points, "closed": bool(closed), "fill": fill,
                             "weight": float(weight), "dash": bool(dash), "loose": bool(loose)})
        return self

    def line(self, x0, y0, x1, y1, **style):
        return self.path([(x0, y0), (x1, y1)], **style)

    def rect(self, x0, y0, x1, y1, radius=0.0, **style):
        return self.path(rounded(x0, y0, x1, y1, radius), closed=True, **style)

    def oval(self, cx, cy, rx, ry, **style):
        return self.path(arc(cx, cy, rx, ry, 0, 360), closed=True, **style)

    def text(self, x, y, value, size):
        self.strokes.append({"kind": "text", "points": np.array([[x, y]], dtype=np.float64),
                             "value": str(value), "size": float(size)})
        return self


def arc(cx, cy, rx, ry, start, end, count=None):
    """Points on an ellipse from ``start`` to ``end`` degrees (0 = +x, 90 = +y)."""
    count = count or max(6, int(abs(end - start) / 9))
    angles = np.radians(np.linspace(start, end, count, endpoint=abs(end - start) < 359.9))
    return np.stack([cx + rx * np.cos(angles), cy + ry * np.sin(angles)], axis=1)


def ring_part(cx, cy, inner, outer, start, end, count=12):
    """A piece of a ring between two ellipses, each given as (rx, ry)."""
    return np.concatenate([arc(cx, cy, *outer, start, end, count), arc(cx, cy, *inner, end, start, count)])


def rounded(x0, y0, x1, y1, radius=0.0):
    x0, x1 = min(x0, x1), max(x0, x1)
    y0, y1 = min(y0, y1), max(y0, y1)
    radius = min(radius, (x1 - x0) / 2, (y1 - y0) / 2)
    if radius <= 1e-4:
        return np.array([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], dtype=np.float64)
    return np.concatenate([
        arc(x0 + radius, y0 + radius, radius, radius, 180, 270, 6),
        arc(x1 - radius, y0 + radius, radius, radius, 270, 360, 6),
        arc(x1 - radius, y1 - radius, radius, radius, 0, 90, 6),
        arc(x0 + radius, y1 - radius, radius, radius, 90, 180, 6),
    ])


def _u(rng, low, high):
    return float(rng.uniform(low, high))


def _bed(rng, style, double, size):
    w = size[0] if size else _u(rng, 1.35, 2.0) if double else _u(rng, 0.85, 1.2)
    d = size[1] if size else _u(rng, 1.85, 2.15)
    x, y = w / 2, d / 2
    out = Drawing()
    top = -y
    if style in ("frame", "band"):
        head = _u(rng, 0.05, 0.12)
        out.rect(-x, -y, x, y, _u(rng, 0, 0.05), fill="paper")
        out.rect(-x, -y, x, -y + head, fill="paper")
        out.rect(-x + 0.05, -y + head, x - 0.05, y - 0.05, _u(rng, 0, 0.1))
        top = -y + head
    else:
        out.rect(-x, -y, x, y, _u(rng, 0.06, 0.16) if style == "wave" else _u(rng, 0, 0.05), fill="paper")
        if rng.random() < 0.35:
            out.line(-x, -y + 0.07, x, -y + 0.07)
            top = -y + 0.07
    pillow_h = _u(rng, 0.26, 0.42)
    pillow_y = top + _u(rng, 0.06, 0.16)
    count = 2 if double else 1
    if double and rng.random() < 0.06:
        count = 1
    gap = _u(rng, 0.05, 0.14)
    each = (w - 0.16 - gap * (count + 1)) / count
    for index in range(count):
        px = -x + 0.08 + gap + index * (each + gap)
        if style == "round_pillow":
            out.oval(px + each / 2, pillow_y + pillow_h / 2, each / 2, pillow_h / 2)
        else:
            radius = 0 if style in ("plain", "boxed") else _u(rng, 0.03, 0.12)
            out.rect(px, pillow_y, px + each, pillow_y + pillow_h, radius)
            if style == "boxed":
                inset = min(each, pillow_h) * 0.16
                out.rect(px + inset, pillow_y + inset, px + each - inset, pillow_y + pillow_h - inset)
            elif style == "frame" and rng.random() < 0.5:
                for sx in (px, px + each):
                    for sy in (pillow_y, pillow_y + pillow_h):
                        cx, cy = px + each / 2, pillow_y + pillow_h / 2
                        out.line(sx + (cx - sx) * 0.12, sy + (cy - sy) * 0.12, sx + (cx - sx) * 0.45, sy + (cy - sy) * 0.45)
    blanket = pillow_y + pillow_h + _u(rng, 0.03, 0.2)
    inner = 0.05 if style in ("frame", "band") else 0.0
    left, right = -x + inner, x - inner
    if style == "wave":
        xs = np.linspace(left, right, 14)
        out.path(np.stack([xs, blanket + 0.035 * np.sin(np.linspace(0, _u(rng, 5, 10), 14))], axis=1))
        for _ in range(int(rng.integers(1, 4))):
            bends = np.clip(_u(rng, left + 0.1, right - 0.1) + np.array([0.0, _u(rng, -0.12, 0.12), _u(rng, -0.2, 0.2)]),
                            left + 0.03, right - 0.03)
            out.path(np.stack([bends, [y - 0.04, (blanket + y) / 2, blanket + 0.15]], axis=1))
    elif style == "diagonal":
        drop = _u(rng, 0.25, 0.6)
        side = 1 if rng.random() < 0.5 else -1
        a, b = (left, right) if side > 0 else (right, left)
        out.path([(a, blanket), (b - side * drop, blanket), (b, blanket + drop)])
        out.path([(b - side * drop, blanket), (b - side * drop * 0.8, blanket + drop * 0.9), (b, blanket + drop)])
    elif style in ("fold", "boxed"):
        fold = _u(rng, 0.18, 0.42)
        side = 1 if rng.random() < 0.5 else -1
        a, b = (left, right) if side > 0 else (right, left)
        out.path([(a, blanket), (b - side * fold, blanket), (b, blanket + fold)])
        out.path([(b - side * fold, blanket), (b - side * fold, blanket + fold), (b, blanket + fold)])
        if rng.random() < 0.4:
            out.line(a, blanket + 0.07, b - side * fold, blanket + 0.07)
    else:
        out.line(left, blanket, right, blanket)
        if style != "round_pillow" and rng.random() < 0.6 or style == "round_pillow":
            second = blanket + _u(rng, 0.08, 0.3)
            out.line(left, second, right, second)
    if style == "band":
        low = y - _u(rng, 0.45, 0.8)
        out.line(left, low, right, low)
        out.line(left, low + 0.3, right, low + 0.3)
    if double and style in ("plain", "frame") and rng.random() < 0.2:
        out.line(0, blanket, 0, y - inner)
    return out, w, d


def _seat_group(rng, style, seats, w, d):
    """A sofa or an armchair: back at the wall, an arm on each side, one cushion per seat."""
    x, y = w / 2, d / 2
    out = Drawing()
    if style == "tub":
        radius = min(x, y)
        shape = np.concatenate([arc(0, -y + radius * (y / radius), x, y, 180, 360, 18), [(x, y), (-x, y)]])
        out.path(shape, closed=True, fill="paper")
        k = _u(rng, 0.62, 0.76)
        out.path(np.concatenate([arc(0, 0.02, x * k, y * k, 180, 360, 16), [(x * k, y), (-x * k, y)]]), closed=True)
        return out
    if style == "swivel":
        out.oval(0, 0, x, y, fill="paper")
        out.path(np.concatenate([arc(0, 0, x * 0.74, y * 0.74, 160, 380, 20)]))
        out.oval(0, y * 0.12, x * 0.55, y * 0.5)
        return out
    back = d * _u(rng, 0.2, 0.32)
    arm = min(w * 0.22, _u(rng, 0.12, 0.24)) if style != "armless" else 0.0
    radius = {"soft": _u(rng, 0.12, 0.22), "cushions": _u(rng, 0.03, 0.1)}.get(style, _u(rng, 0, 0.04))
    out.rect(-x, -y, x, y, radius, fill="paper")
    inner_w = (w - 2 * arm) / seats
    front = y - (_u(rng, 0.0, 0.06) if style in ("cushions", "soft", "bolster") else 0.0)
    if style in ("cushions", "soft", "bolster"):
        out.rect(-x + arm * 0.3, -y, x - arm * 0.3, -y + back, radius)
        if arm:
            if style == "bolster":
                for sx in (-1, 1):
                    out.rect(sx * x, -y + back * 0.4, sx * (x - arm), y - arm / 2)
                    out.oval(sx * (x - arm / 2), y - arm / 2, arm / 2, arm / 2)
            else:
                out.rect(-x, -y + back * 0.5, -x + arm, y, radius)
                out.rect(x - arm, -y + back * 0.5, x, y, radius)
        for index in range(seats):
            sx = -x + arm + index * inner_w
            out.rect(sx, -y + back, sx + inner_w, front, max(0.03, radius))
            if rng.random() < 0.35:
                out.rect(sx + 0.02, -y + back * 0.45, sx + inner_w - 0.02, -y + back, max(0.03, radius))
    elif style == "double":
        inset = _u(rng, 0.03, 0.06)
        out.path([(-x + arm, y), (-x + arm, -y + back), (x - arm, -y + back), (x - arm, y)])
        out.path([(-x + arm - inset, y), (-x + arm - inset, -y + back - inset), (x - arm + inset, -y + back - inset),
                  (x - arm + inset, y)])
        for index in range(1, seats):
            out.line(-x + arm + index * inner_w, -y + back, -x + arm + index * inner_w, y)
    else:  # lines, pillows, armless
        out.line(-x + arm, -y + back, x - arm, -y + back)
        if arm:
            arm_top = -y + back if rng.random() < 0.5 else -y
            out.line(-x + arm, arm_top, -x + arm, y)
            out.line(x - arm, arm_top, x - arm, y)
        top = -y if rng.random() < 0.3 else -y + back
        for index in range(1, seats):
            out.line(-x + arm + index * inner_w, top, -x + arm + index * inner_w, y)
        if style == "pillows":
            for sx in (-1, 1):
                c = np.array([sx * (x - arm - 0.2), -y + back + 0.16])
                half, turn = _u(rng, 0.14, 0.2), math.radians(_u(rng, 15, 60))
                corners = [(math.cos(turn + k * math.pi / 2) * half, math.sin(turn + k * math.pi / 2) * half) for k in range(4)]
                out.path(np.array(corners) + c, closed=True, fill="paper")
    return out


def _sofa(rng, style, size):
    w = size[0] if size else _u(rng, 1.25, 2.45)
    d = size[1] if size else _u(rng, 0.72, 1.0)
    seats = 2 if w < 1.75 else 3 if w > 2.0 else int(rng.integers(2, 4))
    return _seat_group(rng, style, seats, w, d), w, d


def _armchair(rng, style, size):
    w = size[0] if size else _u(rng, 0.68, 1.0)
    d = size[1] if size else _u(rng, 0.68, 0.98)
    if style == "swivel":
        d = w = min(w, d)
    return _seat_group(rng, style, 1, w, d), w, d


def _sofa_corner(rng, style, size):
    """An L: the long back along -y and a second back along one side."""
    w = size[0] if size else _u(rng, 2.0, 3.3)
    d = size[1] if size else _u(rng, 1.45, 2.7)
    deep = _u(rng, 0.8, 1.0)
    back = deep * _u(rng, 0.2, 0.3)
    x, y = w / 2, d / 2
    out = Drawing()
    ell = [(-x, -y), (x, -y), (x, -y + deep), (-x + deep, -y + deep), (-x + deep, y), (-x, y)]
    if style == "soft":
        r = 0.18
        ell = np.concatenate([arc(-x + r, -y + r, r, r, 180, 270, 6), arc(x - r, -y + r, r, r, 270, 360, 6),
                              arc(x - r, -y + deep - r, r, r, 0, 90, 6), arc(-x + deep + r, -y + deep + r, r, r, 270, 180, 6),
                              arc(-x + deep - r, y - r, r, r, 0, 90, 6), arc(-x + r, y - r, r, r, 90, 180, 6)])
    out.path(ell, closed=True, fill="paper")
    chaise = rng.random() < 0.4
    out.path([(x, -y + back), (-x + back, -y + back)] + ([] if chaise else [(-x + back, y)]))
    arm = _u(rng, 0.12, 0.2)
    seats = max(1, round((w - deep - arm) / _u(rng, 0.6, 0.85)))
    if style in ("cushions", "soft"):
        step = (w - deep - arm) / seats
        for index in range(seats):
            left = -x + deep + index * step
            out.rect(left, -y + back, left + step, -y + deep, 0.05)
        out.rect(-x + back, -y + back, -x + deep, -y + deep, 0.05)
        below = max(1, round((d - deep) / 0.75))
        for index in range(below):
            top = -y + deep + index * (d - deep) / below
            out.rect(-x + (0 if chaise else back), top, -x + deep, top + (d - deep) / below, 0.05)
    else:
        step = (w - deep - arm) / seats
        for index in range(seats + 1):
            out.line(-x + deep + index * step, -y + back, -x + deep + index * step, -y + deep)
        out.line(-x + (0 if chaise else back), -y + deep, -x + deep, -y + deep)
        if d - deep > 1.1:
            out.line(-x + back, (-y + deep + y) / 2, -x + deep, (-y + deep + y) / 2)
    out.line(x - arm, -y, x - arm, -y + deep)
    return out, w, d


def _chair(rng, style, size):
    w = size[0] if size else _u(rng, 0.4, 0.58)
    d = size[1] if size else w * _u(rng, 0.92, 1.18)
    if style in ("tablet", "tablet_round") and not size:
        w, d = _u(rng, 0.5, 0.66), _u(rng, 0.52, 0.72)
    if style == "stool":
        w = d = size[0] if size else _u(rng, 0.3, 0.45)
    if style == "circle_back":
        d = w * _u(rng, 1.0, 1.12)
    x, y = w / 2, d / 2
    bar = d * _u(rng, 0.1, 0.18)
    out = Drawing()
    if style == "square":
        out.rect(-x, -y + bar, x, y, fill="paper")
        out.rect(-x, -y, x, -y + bar, fill="paper")
    elif style == "simple":
        out.rect(-x, -y, x, y, _u(rng, 0, 0.06), fill="paper")
        out.line(-x, -y + bar, x, -y + bar)
    elif style == "rounded":
        out.rect(-x * 0.92, -y + bar * 0.9, x * 0.92, y, _u(rng, 0.06, 0.14), fill="paper")
        out.path(np.concatenate([arc(0, -y + bar * 1.6, x, bar * 1.6, 180, 360, 12),
                                 arc(0, -y + bar * 2.2, x * 0.94, bar * 1.5, 360, 180, 12)]), closed=True, fill="paper")
    elif style == "taper":
        k = _u(rng, 0.76, 0.9)
        out.path([(-x * k, -y + bar), (x * k, -y + bar), (x, y), (-x, y)], closed=True, fill="paper")
        out.rect(-x * k, -y, x * k, -y + bar, fill="paper")
    elif style == "arms":
        arm = w * _u(rng, 0.12, 0.18)
        out.rect(-x + arm, -y + bar, x - arm, y, _u(rng, 0, 0.05), fill="paper")
        out.path([(-x, y * 0.7), (-x, -y), (x, -y), (x, y * 0.7), (x - arm, y * 0.7), (x - arm, -y + bar),
                  (-x + arm, -y + bar), (-x + arm, y * 0.7)], closed=True, fill="paper")
    elif style == "office":
        out.rect(-x * 0.74, -y + bar * 1.5, x * 0.74, y, _u(rng, 0.08, 0.16), fill="paper")
        out.path(np.concatenate([arc(0, -y + bar * 1.8, x * 0.8, bar * 1.8, 180, 360, 12),
                                 arc(0, -y + bar * 2.6, x * 0.72, bar * 1.6, 360, 180, 12)]), closed=True, fill="paper")
        for sx in (-1, 1):
            out.rect(sx * x, -y * 0.35, sx * x * 0.8, y * 0.55, 0.02, fill="paper")
    elif style in ("tablet", "tablet_round"):
        out.rect(-x, -y + bar, x * 0.72, y * 0.86, _u(rng, 0, 0.06), fill="paper")
        if rng.random() < 0.6:
            out.path(np.concatenate([arc(-x * 0.14, -y + bar, x * 0.86, bar, 180, 360, 10), [(x * 0.72, -y + bar * 1.6), (-x, -y + bar * 1.6)]]),
                     closed=True, fill="paper")
        else:
            out.rect(-x, -y, x * 0.72, -y + bar, fill="paper")
        if style == "tablet":
            deep = _u(rng, 0.32, 0.5) * d
            out.path([(x * 0.5, -y * 0.35), (x, -y * 0.35), (x, y), (-x * _u(rng, 0.0, 0.4), y), (-x * 0.2, y - deep),
                      (x * 0.5, y - deep)], closed=True, fill="paper")
        else:
            out.path(np.concatenate([[(x, -y * 0.3)], arc(x * 0.3, y * 0.45, x * 0.7, y * 0.55, 0, 180, 14), [(x * 0.52, y * 0.2)]]),
                     closed=True, fill="paper")
    elif style == "circle_back":
        out.oval(0, y - x, x, x, fill="paper")
        out.path(arc(0, y - x, x * 1.0, d - x, 205, 335, 12))
        out.path(arc(0, y - x, x * 0.84, (d - x) * 0.84, 205, 335, 12))
    elif style == "stool":
        out.oval(0, 0, x, y, fill="paper")
        if rng.random() < 0.45:
            out.oval(0, 0, x * 0.78, y * 0.78)
    elif style == "half":
        out.path(np.concatenate([[(-x, -y), (x, -y)], arc(0, y - x * 0.95, x, x * 0.95, 0, 180, 14)]), closed=True, fill="paper")
        out.line(-x, -y + bar, x, -y + bar)
    elif style == "striped":
        bar = d * _u(rng, 0.2, 0.28)
        out.rect(-x, -y + bar, x, y, _u(rng, 0, 0.04), fill="paper")
        out.rect(-x, -y, x, -y + bar, fill="paper")
        for sx in np.linspace(-x, x, int(rng.integers(6, 11)))[1:-1]:
            out.line(sx, -y, sx, -y + bar)
    elif style == "bars":
        gap = d * _u(rng, 0.05, 0.1)
        out.rect(-x * 0.94, -y + bar + gap, x * 0.94, y, _u(rng, 0, 0.05), fill="paper")
        out.rect(-x, -y, x, -y + bar, _u(rng, 0, 0.03), fill="paper")
    elif style == "pads":           # a band behind the seat and a pad for each arm
        seat = x * _u(rng, 0.8, 0.88)
        middle = y - seat
        if rng.random() < 0.5:
            out.oval(0, middle, seat, seat, fill="paper")
        else:
            out.rect(-seat, -y + bar * 1.2, seat, y, seat * _u(rng, 0.3, 0.8), fill="paper")
        reach = _u(rng, 40, 62)
        out.path(ring_part(0, middle, (seat, middle + y - bar), (seat + bar * 0.6, middle + y), 270 - reach, 270 + reach), closed=True, fill="paper")
        low, high = middle - seat * _u(rng, 0.2, 0.4), middle + seat * _u(rng, 0.25, 0.55)
        for sx in (-1, 1):
            out.rect(sx * seat * 0.97, low, sx * x, high, 0.015, fill="paper")
    elif style == "band":           # a round seat with a flat front, held by a thick band in three parts
        wall = x * _u(rng, 0.13, 0.2)
        middle = -y + x
        out.path(np.concatenate([arc(0, middle, x - wall, x - wall, 180, 360, 16), [(x - wall, y * 0.8), (x * 0.5, y), (-x * 0.5, y), (-x + wall, y * 0.8)]]),
                 closed=True, fill="paper")
        ends = _u(rng, 15, 40)
        for start, end in ((180 - ends, 212), (217, 323), (328, 360 + ends)):
            out.path(ring_part(0, middle, (x - wall, x - wall), (x, x), start, end), closed=True, weight=1.3)
    elif style == "person":         # somebody sits on it, seen from above
        out.rect(-x * 0.86, -y + bar, x * 0.86, y * 0.85, 0.07, fill="paper")
        out.path(ring_part(0, 0, (x * 0.8, y * 0.84), (x * 0.92, y), 215, 325), closed=True, fill="paper")
        out.oval(0, -y * 0.1, x, y * _u(rng, 0.3, 0.42), fill="paper")
        for sx in (-1, 1):
            out.path([(sx * x * 0.9, 0), (sx * x * 0.72, y * 0.62), (sx * x * 0.3, y)])
        head = x * _u(rng, 0.34, 0.46)
        out.oval(0, -y * 0.08, head, head, fill="paper")
    elif style == "spokes":
        out.oval(0, y - x * 0.9, x * 0.9, x * 0.9, fill="paper")
        out.path(arc(0, 0, x, y, 190, 350, 16), weight=1.6)
        for angle in (230, 270, 310):
            c, s = math.cos(math.radians(angle)), math.sin(math.radians(angle))
            out.line(x * c, y * s, x * 0.7 * c, y * 0.6 * s)
    elif style == "bucket":
        out.path(np.concatenate([[(x, y)], arc(0, 0, x, y, 360, 180, 16), [(-x, y)], [(-x * 0.7, y)],
                                 arc(0, 0.02, x * 0.7, y * 0.68, 180, 360, 14), [(x * 0.7, y)]]), closed=True, fill="paper")
        out.line(-x * 0.7, y * 0.94, x * 0.7, y * 0.94)
    elif style == "star_base":
        for k in range(5):
            angle = math.radians(90 + 72 * k)
            out.line(0, 0, x * math.cos(angle), y * math.sin(angle))
        out.rect(-x * 0.66, -y * 0.6, x * 0.66, y * 0.72, 0.1, fill="paper")
        out.rect(-x * 0.7, -y, x * 0.7, -y * 0.66, 0.05, fill="paper")
    else:
        raise ValueError(f"unknown chair style: {style}")
    return out, w, d


def _table(rng, style, size):
    w = size[0] if size else _u(rng, 0.8, 2.4)
    d = size[1] if size else _u(rng, 0.55, 1.1)
    x, y = w / 2, d / 2
    out = Drawing()
    if style == "oval":
        out.oval(0, 0, x, y, fill="paper")
        if rng.random() < 0.3:
            out.oval(0, 0, x * 0.9, y * 0.86)
    elif style == "boat":
        bulge = _u(rng, 0.08, 0.2) * d
        xs = np.linspace(-x, x, 16)
        curve = bulge * (1 - (xs / x) ** 2)
        top = np.stack([xs, -y + bulge - curve], axis=1)
        low = np.stack([xs[::-1], y - bulge + curve[::-1]], axis=1)
        out.path(np.concatenate([top, low]), closed=True, fill="paper")
        if rng.random() < 0.4:
            out.rect(-x * 0.6, -0.05, x * 0.6, 0.05)
    elif style == "racetrack":
        out.rect(-x, -y, x, y, y, fill="paper")
        out.rect(-x + 0.07, -y + 0.07, x - 0.07, y - 0.07, y)
    else:
        out.rect(-x, -y, x, y, _u(rng, 0.05, 0.16) if style == "rounded" else 0.0, fill="paper")
    if style == "border" or style == "pedestal":
        inset = _u(rng, 0.03, 0.09)
        out.rect(-x + inset, -y + inset, x - inset, y - inset)
    if style == "pedestal":
        for sx in (-0.55, 0.55) if w > 1.3 else (0.0,):
            out.rect(sx * x - 0.14, -0.14, sx * x + 0.14, 0.14)
    if style == "glass":
        for _ in range(int(rng.integers(2, 4))):
            cx, cy, half = _u(rng, -x * 0.6, x * 0.6), _u(rng, -y * 0.4, y * 0.4), _u(rng, 0.08, 0.2)
            for shift in (0, 0.06):
                out.line(cx - half + shift, cy + half * 0.8, cx + half + shift, cy - half * 0.8)
    if style == "wood":
        for sy in np.linspace(-y, y, int(rng.integers(4, 8)))[1:-1]:
            out.line(-x, sy, x, sy)
    if style == "split":
        for sx in np.linspace(-x, x, int(rng.integers(3, 5)))[1:-1]:
            out.line(sx, -y, sx, y)
    if style == "desk":
        kind = rng.random()
        cx = _u(rng, -x * 0.3, x * 0.3)
        if kind < 0.6:  # a screen and a keyboard
            out.rect(cx - 0.24, -y + 0.06, cx + 0.24, -y + 0.12)
            if rng.random() < 0.6:
                out.line(cx - 0.1, -y + 0.12, cx, -y + 0.2)
                out.line(cx + 0.1, -y + 0.12, cx, -y + 0.2)
            out.rect(cx - 0.2, 0.0, cx + 0.2, min(y - 0.05, 0.14))
        elif kind < 0.8:  # a small screen seen from above
            out.oval(cx, -0.02, 0.09, 0.05)
            out.line(cx - 0.12, 0.05, cx + 0.12, 0.05)
        if w > 1.1 and rng.random() < 0.5:  # drawers on one side
            side = 1 if rng.random() < 0.5 else -1
            out.line(side * (x - 0.4), -y, side * (x - 0.4), y, dash=rng.random() < 0.5)
        if kind >= 0.8:
            out.line(-x, -y + 0.1, x, -y + 0.1)
    if style == "drawer_unit":      # drawers under one end of the desk. They belong to it and are no cabinet
        side, wide = 1 if rng.random() < 0.5 else -1, min(w * 0.45, _u(rng, 0.34, 0.46))
        low, dashed = -y + min(d - 0.03, _u(rng, 0.4, 0.62)), rng.random() < 0.5
        out.rect(side * (x - 0.03), -y + 0.03, side * (x - wide), low, dash=dashed)
        if rng.random() < 0.5:
            out.line(side * (x - 0.03), -y + 0.03, side * (x - wide), low, dash=dashed)
    return out, w, d


def _table_round(rng, style, size):
    w = size[0] if size else _u(rng, 0.55, 1.5)
    r = w / 2
    out = Drawing()
    if style == "octagon":
        out.path(arc(0, 0, r / math.cos(math.pi / 8), r / math.cos(math.pi / 8), 22.5, 382.5, 8), closed=True, fill="paper")
    else:
        out.oval(0, 0, r, r, fill="paper")
    if style == "ring":
        k = _u(rng, 0.82, 0.93)
        out.oval(0, 0, r * k, r * k)
    if style == "ring_dot":
        out.oval(0, 0, r * 0.88, r * 0.88)
        out.oval(0, 0, r * 0.14, r * 0.14)
    if style == "glass":
        for shift in (-0.08, 0.02, 0.1)[: int(rng.integers(2, 4))]:
            out.line(-r * 0.35 + shift, r * 0.35, r * 0.35 + shift, -r * 0.35)
    return out, w, w


def _storage(rng, style, size):
    w = size[0] if size else _u(rng, 0.6, 2.8)
    d = size[1] if size else _u(rng, 0.38, 0.65)
    x, y = w / 2, d / 2
    out = Drawing()
    out.rect(-x, -y, x, y, fill="paper")
    units = 1 if style in ONE_UNIT_STYLES else max(1, round(w / _u(rng, 0.45, 1.05)))
    edges = np.linspace(-x, x, units + 1)
    if style in ("diagonal", "cross", "vee"):
        flip, dashed = rng.random() < 0.5, rng.random() < 0.4
        if dashed and rng.random() < 0.5:       # shelves above eye level, or cabinets that come later
            for row in out.strokes:
                row["dash"] = True
        for index in range(units):
            a, b = edges[index], edges[index + 1]
            if index:
                out.line(a, -y, a, y)
            if style == "vee":
                out.path([(a, -y), ((a + b) / 2, y), (b, -y)])
                continue
            if flip or style == "cross":
                out.line(a, -y, b, y, dash=dashed)
            if not flip or style == "cross":
                out.line(a, y, b, -y, dash=dashed)
    elif style in ("hangers", "rod_dashed"):
        out.line(-x + 0.03, 0, x - 0.03, 0, dash=style == "rod_dashed")
        if style == "hangers":
            step = _u(rng, 0.07, 0.16)
            for sx in np.arange(-x + 0.1, x - 0.06, step):
                lean = _u(rng, -0.05, 0.05)
                half = y * _u(rng, 0.62, 0.8)
                out.line(sx - lean, -half, sx + lean, half)
        else:
            for sx in edges[1:-1]:
                out.line(sx, -y, sx, y)
        if rng.random() < 0.5:
            out.line(-x, y - 0.04, x, y - 0.04)
    elif style == "doors":
        front = y - _u(rng, 0.03, 0.07)
        out.line(-x, front, x, front)
        for sx in edges[1:-1]:
            out.line(sx, -y, sx, y)
        if units == 1:
            out.line(0, -y, 0, y)
    elif style == "shelves":
        for sx in np.arange(-x, x, _u(rng, 0.06, 0.13))[1:]:
            out.line(sx, -y + 0.03, sx, y - 0.03)
    elif style == "drawers":
        for index in range(units):
            a, b = edges[index], edges[index + 1]
            if index:
                out.line(a, -y, a, y)
            out.rect(a + 0.03, y - 0.08, b - 0.03, y)
            out.line((a + b) / 2 - 0.05, y - 0.04, (a + b) / 2 + 0.05, y - 0.04)
    return out, w, d


def _egg(cx, top, half_width, length, count=26):
    """A toilet bowl: flat-ish at the back (``top``), long and round at the front."""
    t = np.linspace(0, 2 * math.pi, count, endpoint=False)
    ys = -np.cos(t)
    xs = np.sin(t) * (1 - 0.17 * ys)
    return np.stack([cx + half_width * xs, top + length * (ys + 1) / 2], axis=1)


def _toilet(rng, style, size):
    w = size[0] if size else _u(rng, 0.36, 0.47)
    d = size[1] if size else _u(rng, 0.62, 0.8)
    if style == "wall_hung" and not size:
        d = _u(rng, 0.48, 0.6)
    x, y = w / 2, d / 2
    tank = d * _u(rng, 0.22, 0.3)
    bowl = x * _u(rng, 0.78, 0.95)
    out = Drawing()
    if style == "wall_hung":
        out.path(np.concatenate([[(-x * 0.9, -y), (x * 0.9, -y)], arc(0, y - x * 1.15, x, x * 1.15, -8, 188, 18)]), closed=True, fill="paper")
        out.path(np.concatenate([[(-x * 0.62, -y + 0.1), (x * 0.62, -y + 0.1)], arc(0, y - x * 1.1, x * 0.7, x * 0.85, -8, 188, 16)]), closed=True)
        return out, w, d
    if style == "one_piece":
        out.path(np.concatenate([rounded(-x, -y, x, -y + tank * 1.2, 0.04)[:12], [(bowl, -y + tank * 1.1)],
                                 arc(0, y - bowl * 1.2, bowl, bowl * 1.2, 0, 180, 18), [(-bowl, -y + tank * 1.1)]])[
                     [*range(0, 12), *range(12, 32)]], closed=True, fill="paper")
        out.path(_egg(0, -y + tank * 1.15, bowl * 0.74, d - tank * 1.15 - 0.05), closed=True)
        out.line(-x * 0.9, -y + tank, x * 0.9, -y + tank)
        return out, w, d
    gap = _u(rng, -0.03, 0.02)
    if style == "square_bowl":
        out.rect(-bowl, -y + tank + gap, bowl, y, _u(rng, 0.08, 0.15), fill="paper")
        out.rect(-bowl * 0.72, -y + tank + 0.06, bowl * 0.72, y - 0.05, 0.08)
    elif style == "tank_oval":
        half = (d - tank - gap) / 2
        out.oval(0, y - half, bowl, half, fill="paper")
        if rng.random() < 0.5:
            out.oval(0, y - half, bowl * 0.72, half * 0.76)
    elif style == "neck":           # the bowl stands off the tank on a narrow neck
        half = (d - tank) * _u(rng, 0.34, 0.4)
        narrow = bowl * _u(rng, 0.45, 0.7)
        out.path([(-narrow, -y + tank), (narrow, -y + tank), (bowl * 0.75, y - half * 1.35), (-bowl * 0.75, y - half * 1.35)], closed=True, fill="paper")
        out.oval(0, y - half, bowl, half, fill="paper")
        out.oval(0, y - half, bowl * 0.74, half * 0.74)
        if rng.random() < 0.6:
            for sx in (-0.4, 0.4):
                out.oval(sx * narrow, -y + tank + 0.07, 0.013, 0.013, fill="ink")
    elif style == "taper":
        out.path(np.concatenate([[(-bowl * 0.6, -y + tank), (bowl * 0.6, -y + tank)], arc(0, y - bowl * 0.9, bowl, bowl * 0.9, 0, 180, 16)]),
                 closed=True, fill="paper")
        out.oval(0, y - bowl * 0.95, bowl * 0.68, bowl * 0.72)
    else:
        length = d - tank - gap
        out.path(_egg(0, y - length, bowl, length), closed=True, fill="paper")
        rings = (0.76,) if style != "rings" else (0.82, 0.62, 0.2)
        for k in rings:
            out.path(_egg(0, y - length * (0.5 + k / 2), bowl * k, length * k), closed=True)
    out.rect(-x, -y, x, -y + tank, _u(rng, 0, 0.05), fill="paper")
    if style == "button":
        out.oval(0, -y + tank / 2, 0.03, 0.03)
        out.line(-x * 0.86, -y + tank * 0.8, x * 0.86, -y + tank * 0.8)
    elif rng.random() < 0.3:
        out.line(-x, -y + tank * 0.78, x, -y + tank * 0.78)
    return out, w, d


def _tap(out, x, y, rng, reach=0.13):
    kind = rng.random()
    if kind < 0.35:
        out.rect(x - 0.02, y, x + 0.02, y + reach, 0.01)
        out.line(x - 0.07, y + 0.02, x + 0.07, y + 0.02)
    elif kind < 0.6:
        out.oval(x, y + 0.03, 0.025, 0.025)
        out.line(x, y + 0.03, x, y + reach)
    elif kind < 0.8:
        for sx in (-0.07, 0.07):
            out.oval(x + sx, y + 0.03, 0.018, 0.018)
        out.line(x, y + 0.01, x, y + reach * 0.8)


def _wash_basin(rng, style, size):
    w = size[0] if size else _u(rng, 0.42, 0.72)
    d = size[1] if size else _u(rng, 0.36, 0.56)
    x, y = w / 2, d / 2
    out = Drawing()
    drain = _u(rng, 0.014, 0.026)
    if style == "corner":
        side = min(w, d) if size else _u(rng, 0.4, 0.6)
        w = d = side
        x = y = side / 2
        out.path(np.concatenate([[(-x, -y), (x, -y)], [(x, -y + side * 0.35)], arc(-x + side * 0.35, -y + side * 0.35, side * 0.65, side * 0.65, 0, 90, 10),
                                 [(-x, y)]]), closed=True, fill="paper")
        out.oval(-x + side * 0.46, -y + side * 0.46, side * 0.27, side * 0.27)
        out.oval(-x + side * 0.46, -y + side * 0.46, drain, drain)
        return out, w, d
    if style == "half_round":
        out.path(np.concatenate([[(-x, -y), (x, -y)], arc(0, -y, x, d, 0, 180, 18)]), closed=True, fill="paper")
        out.path(np.concatenate([[(-x * 0.7, -y + 0.09), (x * 0.7, -y + 0.09)], arc(0, -y + 0.09, x * 0.7, d * 0.68, 0, 180, 16)]), closed=True)
        out.oval(0, -y + d * 0.42, drain, drain)
        return out, w, d
    if style == "notch":            # a round bowl that bends in around the tap
        turn = np.linspace(0, 2 * math.pi, 48, endpoint=False)
        dent = np.exp(-((np.degrees(turn) - 270) / _u(rng, 16, 30)) ** 2)
        top = height = None
        for size, deep in ((1.0, _u(rng, 0.1, 0.3)), (_u(rng, 0.74, 0.86), _u(rng, 0.4, 0.62))):
            reach = size * (1 - deep * dent)
            shape = np.stack([x * reach * np.cos(turn), np.sin(turn) * reach], axis=1)
            if top is None:
                top, height = shape[:, 1].min(), np.ptp(shape[:, 1])
                out.path(shape * (1, d / height) - (0, y + top * d / height), closed=True, fill="paper")
            else:
                out.path(shape * (1, d / height) - (0, y + top * d / height), closed=True)
        out.oval(0, 0, drain * 1.4, drain * 1.4, fill="ink")
        out.line(0, 0, 0, -y * 0.55, weight=1.6)
        return out, w, d
    if style == "dark_corners":     # a small basin with a dark triangle on each side of its taps
        out.rect(-x, -y, x, y, _u(rng, 0.0, 0.08), fill="paper")
        for sx in (-1, 1):
            out.path([(sx * x, -y), (sx * x * _u(rng, 0.35, 0.6), -y), (sx * x, -y + d * _u(rng, 0.3, 0.5))], closed=True, fill="ink")
        for sx in (-0.3, 0.05, 0.36):
            out.oval(sx * x, -y + d * 0.26, drain, drain, fill="ink")
        return out, w, d
    if style == "knobs":            # only the bowl and its taps, as drawn in a worktop
        out.path(np.concatenate([arc(0, y * 0.15, x, y * 0.85, 0, 360)]), closed=True, fill="paper")
        for sx, size in ((-0.5, 0.02), (0.0, 0.028), (0.5, 0.02)):
            out.oval(sx * x, -y + 0.03, size, size, fill="ink")
        out.line(0, -y + 0.03, 0, -y * 0.3, weight=1.8)
        out.oval(0, y * 0.15, drain, drain)
        return out, w, d
    if style == "pedestal":
        out.path(np.concatenate([[(-x, -y), (x, -y), (x, 0.0)], arc(0, 0.0, x, y, 0, 180, 16), [(-x, 0.0)]]), closed=True, fill="paper")
        out.oval(0, y * 0.12, x * 0.7, y * 0.62)
    elif style == "oval":
        out.oval(0, 0, x, y, fill="paper")
        out.oval(0, y * 0.08, x * 0.76, y * 0.7)
    elif style == "vessel":
        out.rect(-x, -y, x, y, fill="paper")
        r = min(x, y) * 0.8
        out.oval(0, y * 0.06, r, r)
    elif style in ("rect", "trough"):
        out.rect(-x, -y, x, y, _u(rng, 0, 0.05), fill="paper")
        out.rect(-x + 0.05, -y + 0.1, x - 0.05, y - 0.05, 0.03 if style == "rect" else 0.0)
        if style == "trough":
            for sx, sy in ((-x + 0.05, -y + 0.1), (x - 0.05, -y + 0.1), (x - 0.05, y - 0.05), (-x + 0.05, y - 0.05)):
                out.line(sx, sy, sx * 0.35, sy * 0.3 + 0.02)
    else:
        out.rect(-x, -y, x, y, _u(rng, 0, 0.1), fill="paper")
        out.oval(0, y * 0.12, x * 0.74, y * 0.66)
    if rng.random() < 0.75:
        out.oval(0, y * _u(rng, -0.1, 0.2), drain, drain)
    _tap(out, 0, -y + 0.015, rng)
    return out, w, d


def _kitchen_sink(rng, style, size):
    w = size[0] if size else _u(rng, 0.46, 0.66) if style in ("single", "bare") else _u(rng, 0.74, 1.2)
    d = size[1] if size else _u(rng, 0.4, 0.56)
    x, y = w / 2, d / 2
    out = Drawing()
    if style == "bare":             # one bowl in the worktop, without a rim
        out.rect(-x, -y, x, y, _u(rng, 0, 0.1), fill="paper")
        if rng.random() < 0.7:
            out.oval(0, -y * _u(rng, 0.3, 0.75), 0.024, 0.024, fill="ink")
        if rng.random() < 0.5:
            out.line(0, -y, 0, -y * 0.3, weight=1.6)
        return out, w, d
    out.rect(-x, -y, x, y, _u(rng, 0, 0.06), fill="paper")
    top, low, side = -y + _u(rng, 0.06, 0.1), y - 0.04, 0.04
    bowls = []
    if style == "single":
        bowls = [(-x + side, x - side)]
    elif style == "drainer":
        cut = _u(rng, 0.0, 0.14) * w
        bowls = [(-x + side, cut)]
        for sx in np.linspace(cut + 0.06, x - 0.05, int(rng.integers(4, 8))):
            out.line(sx, top + 0.02, sx, low - 0.02)
    elif style == "one_half":
        cut = x * _u(rng, 0.2, 0.4)
        bowls = [(-x + side, cut - 0.02), (cut + 0.02, x - side)]
    else:
        bowls = [(-x + side, -0.02), (0.02, x - side)]
    for a, b in bowls:
        if style == "round_bowls":
            r = min((b - a) / 2, (low - top) / 2)
            out.oval((a + b) / 2, (top + low) / 2, r, r)
        else:
            out.rect(a, top, b, low, 0.0 if style == "slopes" else _u(rng, 0.02, 0.08))
        cx, cy = (a + b) / 2, (top + low) / 2
        if style == "slopes":
            for sx in (a, b):
                for sy in (top, low):
                    out.line(sx, sy, cx, cy)
        out.oval(cx, cy, 0.025, 0.025)
    _tap(out, (bowls[0][1] if len(bowls) > 1 else (bowls[0][0] + bowls[0][1]) / 2), -y + 0.01, rng, 0.16)
    if rng.random() < 0.5 and w > 0.7:
        out.strokes = [dict(row, points=row["points"] * np.array([-1.0, 1.0])) for row in out.strokes]
    return out, w, d


def _stove(rng, style, size):
    w = size[0] if size else _u(rng, 0.56, 0.92)
    d = size[1] if size else _u(rng, 0.48, 0.64)
    if style == "two" and not size:
        w, d = _u(rng, 0.6, 0.78), _u(rng, 0.34, 0.45)
    x, y = w / 2, d / 2
    out = Drawing()
    out.rect(-x, -y, x, y, _u(rng, 0, 0.04), fill="paper")
    strip = 0.0
    if style in ("knobs", "mixed") or rng.random() < 0.15:
        strip = _u(rng, 0.07, 0.11)
        out.line(-x, y - strip, x, y - strip)
        for sx in np.linspace(-x * 0.7, x * 0.7, int(rng.integers(3, 6))):
            out.oval(sx, y - strip / 2, 0.016, 0.016)
    usable = d - strip
    cy0 = -y + usable / 2
    if style == "two":
        centres = [(-x * 0.5, cy0, 1.0), (x * 0.5, cy0, 1.0)]
        r = min(usable * 0.34, w * 0.19)
    else:
        centres = [(sx * x * 0.5, cy0 + sy * usable * 0.25, 1.0) for sx in (-1, 1) for sy in (-1, 1)]
        r = min(usable * 0.19, w * 0.19)
        if style == "five":
            centres = [(sx * x * 0.62, cy, 0.85) for sx, cy, _ in [(-1, cy0 - usable * 0.25, 1), (-1, cy0 + usable * 0.25, 1),
                                                                 (1, cy0 - usable * 0.25, 1), (1, cy0 + usable * 0.25, 1)]] + [(0, cy0, 1.1)]
        if style == "mixed":
            centres = [(cx, cy, 1.15 if index in (0, 3) else 0.75) for index, (cx, cy, _) in enumerate(centres)]
    for cx, cy, k in centres:
        radius = r * k * _u(rng, 0.86, 1.05)
        if style == "grates":
            out.rect(cx - radius * 1.15, cy - radius * 1.15, cx + radius * 1.15, cy + radius * 1.15)
            out.line(cx - radius * 1.15, cy, cx + radius * 1.15, cy)
            out.line(cx, cy - radius * 1.15, cx, cy + radius * 1.15)
            radius *= 0.6
        out.oval(cx, cy, radius, radius)
        if style == "four_rings" or style == "knobs" and rng.random() < 0.5 or style == "two":
            out.oval(cx, cy, radius * 0.55, radius * 0.55)
        if style == "four_cross":
            k = _u(rng, 1.0, 1.35)
            out.line(cx - radius * k, cy, cx + radius * k, cy)
            out.line(cx, cy - radius * k, cx, cy + radius * k)
    return out, w, d


def _fridge(rng, style, size):
    w = size[0] if size else _u(rng, 0.58, 0.95)
    d = size[1] if size else _u(rng, 0.58, 0.8)
    x, y = w / 2, d / 2
    out = Drawing()
    out.rect(-x, -y, x, y, _u(rng, 0, 0.04), fill="paper")
    front = y - _u(rng, 0.05, 0.1)
    if style in ("door", "double", "swing"):
        out.line(-x, front, x, front)
        if style == "double":
            out.line(0, front, 0, y)
            out.line(-0.05, y, -0.05, y + 0.03, loose=True)
            out.line(0.05, y, 0.05, y + 0.03, loose=True)
        else:
            side = 1 if rng.random() < 0.5 else -1
            out.rect(side * x * 0.86, y, side * x * 0.5, y + 0.03, loose=True)
            if style == "swing":
                out.path(arc(-side * x, y, w, w, 0 if side > 0 else 180, 90, 12), dash=True, loose=True)
                out.line(-side * x, y, -side * x, y + w, loose=True)
    if style == "diagonal":
        out.line(-x, -y, x, y, dash=rng.random() < 0.5)
    if style == "cross":
        out.line(-x, -y, x, y, dash=rng.random() < 0.3)
        out.line(-x, y, x, -y, dash=rng.random() < 0.3)
    if style == "star":
        r = min(x, y) * 0.55
        for k in range(3):
            c, s = math.cos(k * math.pi / 3), math.sin(k * math.pi / 3)
            out.line(-r * c, -r * s, r * c, r * s)
            for sign in (-1, 1):
                px, py = sign * r * 0.6 * c, sign * r * 0.6 * s
                for turn in (-0.6, 0.6):
                    a = math.atan2(sign * s, sign * c) + turn
                    out.line(px, py, px + r * 0.3 * math.cos(a), py + r * 0.3 * math.sin(a))
    if style == "text" or style in ("diagonal", "cross", "door") and rng.random() < 0.5:
        out.text(0, -0.02, str(rng.choice(["REF", "REF.", "REF", "FRIDGE", "Ref.", "REFRIG."])), w * _u(rng, 0.2, 0.3))
    return out, w, d


def _shower(rng, style, size):
    w = size[0] if size else _u(rng, 0.75, 1.25)
    d = size[1] if size else (w if rng.random() < 0.6 else _u(rng, 0.75, 1.2))
    x, y = w / 2, d / 2
    out = Drawing()
    if style in ("quadrant", "neo"):
        w = d = min(w, d)
        x = y = w / 2
        k = _u(rng, 0.35, 0.55) * w
        if style == "quadrant":
            shape = np.concatenate([[(-x, -y), (x, -y), (x, y - (w - k) - 0.0)], arc(-x + k, -y + k, w - k, w - k, 0, 90, 12), [(-x, y)]])
        else:
            shape = np.array([(-x, -y), (x, -y), (x, -y + k), (-x + k, y), (-x, y)])
        out.path(shape, closed=True, fill="paper")
        inner = np.array([-x, -y]) + (shape - np.array([-x, -y])) * 0.9 + 0.03
        out.path(inner, closed=True)
        out.oval(-x + w * 0.35, -y + w * 0.35, 0.035, 0.035)
        return out, w, d
    out.rect(-x, -y, x, y, fill="paper")
    if style == "cross":
        out.line(-x, -y, x, y)
        out.line(-x, y, x, -y)
        out.oval(0, 0, 0.05, 0.05, fill="paper")
    elif style == "tray":
        inset = _u(rng, 0.04, 0.09)
        out.rect(-x + inset, -y + inset, x - inset, y - inset, _u(rng, 0, 0.08))
        if rng.random() < 0.5:
            out.oval(0, 0, 0.045, 0.045)
        else:
            out.oval(-x + 0.2, -y + 0.2, 0.045, 0.045)
        if rng.random() < 0.4:
            out.line(-x + inset, y - inset, x - inset, -y + inset)
    elif style == "head":
        cx, cy = 0.0, -y + 0.14
        out.oval(cx, cy, 0.07, 0.07)
        out.line(cx, -y, cx, cy - 0.07)
        for k in range(5):
            a = math.radians(30 + 30 * k)
            out.line(cx + 0.1 * math.cos(a), cy + 0.1 * math.sin(a), cx + 0.26 * math.cos(a), cy + 0.26 * math.sin(a), dash=rng.random() < 0.3)
        if rng.random() < 0.6:
            out.oval(_u(rng, -0.1, 0.1), y * 0.3, 0.04, 0.04)
    elif style == "tiles":
        step = _u(rng, 0.12, 0.2)
        for sx in np.arange(-x + step, x, step):
            out.line(sx, -y, sx, y, weight=0.6)
        for sy in np.arange(-y + step, y, step):
            out.line(-x, sy, x, sy, weight=0.6)
        out.oval(0, 0, 0.06, 0.06, fill="paper")
    elif style == "slope":
        cx, cy = _u(rng, -x * 0.4, x * 0.4), -y * 0.4
        for sx in (-x, x):
            for sy in (-y, y):
                out.line(sx, sy, cx, cy)
        out.rect(cx - 0.05, cy - 0.05, cx + 0.05, cy + 0.05, fill="paper")
    return out, w, d


def _bathtub(rng, style, size):
    w = size[0] if size else _u(rng, 1.4, 1.85)
    d = size[1] if size else _u(rng, 0.68, 0.9)
    x, y = w / 2, d / 2
    out = Drawing()
    if style == "corner":
        w = d = _u(rng, 1.3, 1.55) if not size else min(size)
        x = y = w / 2
        shape = np.array([(-x, -y), (x, -y), (x, -y + w * 0.35), (-x + w * 0.35, y), (-x, y)])
        out.path(shape, closed=True, fill="paper")
        c = np.array([-x + w * 0.36, -y + w * 0.36])
        t = math.radians(-45)
        ell = arc(0, 0, w * 0.42, w * 0.25, 0, 360)
        out.path(np.stack([ell[:, 0] * math.cos(t) - ell[:, 1] * math.sin(t), ell[:, 0] * math.sin(t) + ell[:, 1] * math.cos(t)], axis=1) + c, closed=True)
        out.oval(c[0], c[1], 0.03, 0.03)
        return out, w, d
    if style == "freestanding":
        out.oval(0, 0, x, y, fill="paper")
        out.oval(0, 0, x * 0.86, y * 0.76)
        out.oval(0, 0, 0.03, 0.03)
        return out, w, d
    out.rect(-x, -y, x, y, _u(rng, 0, 0.05), fill="paper")
    m = _u(rng, 0.05, 0.1)
    if style == "oval":
        out.oval(0, 0, x - m, y - m)
        drain = -x + m + 0.22
    else:
        r = y - m
        out.path(np.concatenate([[(-x + m, -y + m), (x - m - r * 0.8, -y + m)], arc(x - m - r * 0.8, 0, r * 0.8, r, 270, 450, 16), [(-x + m, y - m)]]),
                 closed=True)
        if style == "double":
            k = 0.05
            out.path(np.concatenate([[(-x + m + k, -y + m + k), (x - m - r * 0.8, -y + m + k)],
                                     arc(x - m - r * 0.8, 0, r * 0.8 - k, r - k, 270, 450, 16), [(-x + m + k, y - m - k)]]), closed=True)
        drain = -x + m + 0.16
    out.oval(drain, 0, 0.03, 0.03)
    if rng.random() < 0.7:
        out.rect(-x + 0.01, -0.03, -x + m + 0.06, 0.03, 0.01)
    if rng.random() < 0.5:
        out.strokes = [dict(row, points=row["points"] * np.array([-1.0, 1.0])) for row in out.strokes]
    return out, w, d


def _washing_machine(rng, style, size):
    w = size[0] if size else _u(rng, 0.52, 0.72)
    d = size[1] if size else w * _u(rng, 0.92, 1.1)
    x, y = w / 2, d / 2
    out = Drawing()
    out.rect(-x, -y, x, y, _u(rng, 0, 0.06), fill="paper")
    r = min(x, y)
    if style == "drum":
        out.oval(0, 0, r * 0.78, r * 0.78)
    elif style == "double_ring":
        out.oval(0, 0, r * 0.82, r * 0.82)
        k = _u(rng, 0.3, 0.6)
        out.oval(0, 0, r * k, r * k)
    elif style == "panel":
        strip = d * _u(rng, 0.14, 0.22)
        out.line(-x, -y + strip, x, -y + strip)
        out.oval(0, strip / 2, r * 0.68, r * 0.68)
        for sx in (-0.6, -0.4):
            out.oval(sx * x, -y + strip / 2, 0.015, 0.015)
    elif style == "text":
        if rng.random() < 0.5:
            out.oval(0, 0, r * 0.8, r * 0.8)
        out.text(0, 0, str(rng.choice(["WM", "W.M.", "W/M", "WASH", "W"])), w * 0.26)
    elif style == "door_arc":
        out.line(-x, y - 0.06, x, y - 0.06)
        out.path(arc(0, y, r * 0.6, r * 0.4, 180, 360, 14))
        out.path(arc(0, y, r * 0.42, r * 0.26, 180, 360, 12))
    elif style == "toploader":
        out.rect(-x * 0.78, -y * 0.45, x * 0.78, y * 0.82, 0.05)
        out.line(-x, -y * 0.62, x, -y * 0.62)
        for sx in (-0.6, -0.2, 0.2):
            out.oval(sx * x, -y * 0.8, 0.018, 0.018)
    return out, w, d


def _plant(rng, style, size):
    w = size[0] if size else _u(rng, 0.32, 1.0)
    r = w / 2
    out = Drawing()
    count = int(rng.integers(6, 14))
    turn = _u(rng, 0, 360)
    if style in ("leaves", "pot", "palm"):
        if style == "pot":
            out.oval(0, 0, r * 0.42, r * 0.42)
        for k in range(count):
            a = math.radians(turn + 360 * k / count + _u(rng, -8, 8))
            reach, half = r * _u(rng, 0.8, 1.0), r * (_u(rng, 0.09, 0.2) if style != "palm" else 0.07)
            c, s = math.cos(a), math.sin(a)
            bend = 0.0 if style != "palm" else _u(rng, 0.12, 0.3) * r
            leaf = [(0, 0), (reach * 0.5 * c - (half + bend) * s, reach * 0.5 * s + (half + bend) * c), (reach * c, reach * s),
                    (reach * 0.5 * c + (half - bend) * s, reach * 0.5 * s - (half - bend) * c)]
            out.path(leaf, closed=True)
            if rng.random() < 0.4:
                out.line(0, 0, reach * 0.9 * c, reach * 0.9 * s, weight=0.7)
    elif style == "star":
        for k in range(count + 4):
            a = math.radians(turn + 360 * k / (count + 4))
            c, s = math.cos(a), math.sin(a)
            reach = r * _u(rng, 0.78, 1.0)
            out.line(0, 0, reach * c, reach * s, weight=0.8)
            for step in (0.45, 0.65, 0.85):
                for side in (-0.7, 0.7):
                    out.line(reach * step * c, reach * step * s, reach * step * c + r * 0.16 * math.cos(a + side),
                             reach * step * s + r * 0.16 * math.sin(a + side), weight=0.7)
    else:
        bumps = int(rng.integers(7, 13))
        a = np.linspace(0, 2 * math.pi, bumps * 8, endpoint=False)
        k = r * (0.88 + 0.12 * np.abs(np.sin(a * bumps / 2)))
        out.path(np.stack([k * np.cos(a), k * np.sin(a)], axis=1), closed=True, fill="paper")
        if style == "cloud":
            for spoke in range(int(rng.integers(5, 10))):
                b = _u(rng, 0, 2 * math.pi)
                out.line(r * 0.12 * math.cos(b), r * 0.12 * math.sin(b), r * 0.7 * math.cos(b), r * 0.7 * math.sin(b), weight=0.7)
        else:
            for _ in range(int(rng.integers(8, 18))):
                b, k1 = _u(rng, 0, 2 * math.pi), r * _u(rng, 0.1, 0.72)
                out.oval(k1 * math.cos(b), k1 * math.sin(b), r * 0.03, r * 0.03)
    return out, w, w


# Styles without a direction a reader can see: the drawing looks the same from every side.
_ROUND_STYLES = {("chair", "stool"), ("bathtub", "freestanding")}
_NO_DIRECTION = {"table", "table_round", "plant", "shower"}


def has_direction(name, style):
    return name not in _NO_DIRECTION and (name, style) not in _ROUND_STYLES


def draw(name, style, rng, size=None):
    """Return ``(drawing, width, depth)`` in metres for one piece of a detector class."""
    if name not in CLASS_INDEX:
        raise ValueError(f"unknown class: {name}")
    if style not in STYLES[name] + KEPT_APART_STYLES[name]:
        raise ValueError(f"unknown style for {name}: {style}")
    if name in ("bed_single", "bed_double"):
        return _bed(rng, style, name == "bed_double", size)
    return {"sofa": _sofa, "sofa_corner": _sofa_corner, "armchair": _armchair, "chair": _chair, "table": _table,
            "table_round": _table_round, "storage": _storage, "toilet": _toilet, "wash_basin": _wash_basin,
            "kitchen_sink": _kitchen_sink, "stove": _stove, "fridge": _fridge, "shower": _shower, "bathtub": _bathtub,
            "washing_machine": _washing_machine, "plant": _plant}[name](rng, style, size)


def draw_unlabelled(name, rng, size=None):
    """Things a plan shows that the detector must leave alone."""
    out = Drawing()
    w, d = size or {"night_table": (_u(rng, 0.38, 0.55),) * 2, "tv_bench": (_u(rng, 1.2, 2.2), _u(rng, 0.35, 0.5)),
                    "counter": (_u(rng, 1.5, 4.0), _u(rng, 0.5, 0.65)), "bench": (_u(rng, 1.1, 1.9), _u(rng, 0.35, 0.5)),
                    "rug": (_u(rng, 1.6, 3.0), _u(rng, 1.2, 2.0)), "urinal": (_u(rng, 0.3, 0.38), _u(rng, 0.3, 0.38)),
                    "lamp": (_u(rng, 0.25, 0.4),) * 2, "partition": (_u(rng, 1.0, 3.0), 0.05),
                    "whiteboard": (_u(rng, 1.2, 3.0), 0.08), "car": (_u(rng, 1.7, 1.95), _u(rng, 4.0, 4.8)),
                    "machine_box": (_u(rng, 0.6, 2.2), _u(rng, 0.6, 1.4)), "void_cross": (_u(rng, 1.2, 3.2), _u(rng, 1.2, 3.2)),
                    "tank": (_u(rng, 0.9, 2.4),) * 2}[name]
    x, y = w / 2, d / 2
    if name == "night_table":
        out.rect(-x, -y, x, y, fill="paper")
        if rng.random() < 0.45:
            r = x * _u(rng, 0.35, 0.6)
            out.oval(0, 0, r, r)
            if rng.random() < 0.6:
                out.line(-r * 1.3, 0, r * 1.3, 0)
                out.line(0, -r * 1.3, 0, r * 1.3)
        elif rng.random() < 0.3:
            out.line(-x, y - 0.05, x, y - 0.05)
    elif name == "tv_bench":
        out.rect(-x, -y, x, y, fill="paper")
        if rng.random() < 0.7:
            half = x * _u(rng, 0.4, 0.8)
            out.rect(-half, -0.03, half, 0.03)
            if rng.random() < 0.5:
                out.path([(-half * 0.4, -0.03), (-half * 0.25, -0.1), (half * 0.25, -0.1), (half * 0.4, -0.03)])
    elif name == "counter":
        out.rect(-x, -y, x, y, fill="paper")
        if rng.random() < 0.3:
            out.line(-x, y + 0.04, x, y + 0.04, loose=True)
    elif name == "bench":
        out.rect(-x, -y, x, y, _u(rng, 0, 0.05), fill="paper")
        if rng.random() < 0.6:
            out.text(0, 0, "BENCH", min(d * 0.45, w / 5))
    elif name == "rug":
        out.rect(-x, -y, x, y, dash=rng.random() < 0.4)
        if rng.random() < 0.6:
            out.rect(-x + 0.1, -y + 0.1, x - 0.1, y - 0.1)
        if rng.random() < 0.4:
            for sy in np.arange(-y, y, 0.06):
                out.line(-x - 0.06, sy, -x, sy, weight=0.6)
                out.line(x, sy, x + 0.06, sy, weight=0.6)
    elif name == "urinal":
        out.path(np.concatenate([[(-x, -y), (x, -y)], arc(0, -y + d * 0.35, x, d * 0.65, 0, 180, 12)]), closed=True, fill="paper")
        out.oval(0, 0, x * 0.5, y * 0.5)
    elif name == "lamp":
        out.oval(0, 0, x, y)
        out.line(-x, 0, x, 0)
        out.line(0, -y, 0, y)
    elif name in ("partition", "whiteboard"):
        out.rect(-x, -y, x, y, fill="paper")
    elif name == "car":
        out.rect(-x, -y, x, y, 0.3, fill="paper")
        out.path([(-x * 0.8, -y * 0.45), (x * 0.8, -y * 0.45), (x * 0.68, -y * 0.2), (-x * 0.68, -y * 0.2)], closed=True)
        out.path([(-x * 0.68, y * 0.5), (x * 0.68, y * 0.5), (x * 0.8, y * 0.68), (-x * 0.8, y * 0.68)], closed=True)
        out.line(-x * 0.68, -y * 0.2, -x * 0.68, y * 0.5)
        out.line(x * 0.68, -y * 0.2, x * 0.68, y * 0.5)
        for sx in (-1, 1):
            out.oval(sx * x * 0.65, -y * 0.93, 0.12, 0.08)
    elif name == "machine_box":
        out.rect(-x, -y, x, y, fill="paper", dash=rng.random() < 0.2)
        if rng.random() < 0.5:
            out.rect(-x + 0.07, -y + 0.07, x - 0.07, y - 0.07)
        out.text(0, 0, str(rng.choice(["GENSET", "ATM", "ACCU", "UPS", "MFP", "SAFE", "PANEL", "RACK", "PUMP"])), min(w / 6, d * 0.4))
    elif name == "void_cross":
        out.rect(-x, -y, x, y)
        out.line(-x, -y, x, y)
        out.line(-x, y, x, -y)
        if rng.random() < 0.3:
            out.rect(-x + 0.12, -y + 0.12, x - 0.12, y - 0.12)
    elif name == "tank":
        out.oval(0, 0, x, y)
        if rng.random() < 0.5:
            out.oval(0, 0, x * 0.3, y * 0.3)
        out.text(0, 0, str(rng.choice(["TANK", "WATER TANK", "W.T.", "DIESEL"])), w * 0.12)
    else:
        raise ValueError(f"unknown drawing: {name}")
    return out, w, d


def visible_points(drawing, *, cut_front=None):
    """Points that define the box of a piece. ``cut_front`` hides everything beyond that y (tucked chairs)."""
    parts = [row["points"] for row in drawing.strokes if row["kind"] == "path" and not row["loose"]]
    if not parts:
        raise ValueError("a drawing without strokes has no box")
    points = np.concatenate(parts)
    if cut_front is not None:
        points = np.stack([points[:, 0], np.minimum(points[:, 1], cut_front)], axis=1)
    return points

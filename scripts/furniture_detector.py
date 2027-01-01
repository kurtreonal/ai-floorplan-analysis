"""Find furniture on a floor plan page: scale, tiles, joining, direction and suggestions.

This is a tool of its own, separate from the electrical symbol detector, and the app does
not use it yet. What it finds are suggestions for a Designer, never facts, and furniture
never counts in materials, prices, routes or reports.

Steps:
1. Scale. The model works at about 80 pixels per metre. When the plan's scale is known it
   is used; otherwise the page is tried at a few sizes and the finds themselves tell the
   scale (a chair is about half a metre, a toilet about 70 cm, a bed two metres).
2. Tiles of 640 px that overlap by 256 px, 3.2 m, so nearly every piece is whole in one.
3. Joining. A whole view wins over a view cut by a tile's edge, two halves of a long piece
   are put together, and one thing never keeps two names. The page is read a second time, turned
   a quarter, and a find that only one look sees loses half of its score.
4. Direction. Two points per piece, the middle of its back and of its front.
5. Suggestions. Tables and chairs are put together into the pieces of the furniture tool.

Example:
  backend/.venv/Scripts/python.exe scripts/furniture_detector.py page.png \
      --weights storage/training/furniture-run-v1/train/weights/best.pt --picture out.jpg
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import sys
import time
from dataclasses import asdict, dataclass, replace
from pathlib import Path

os.environ.setdefault("YOLO_AUTOINSTALL", "false")
os.environ.setdefault("YOLO_OFFLINE", "true")
sys.path.insert(0, str(Path(__file__).resolve().parent))

import cv2  # noqa: E402
import numpy as np  # noqa: E402

from furniture_shapes import CLASSES  # noqa: E402
from score_labelling_set import iou  # noqa: E402

TILE = 640
STRIDE = 384
MODEL_PIXELS_PER_METER = 80.0
THRESHOLD = 0.5                  # this and the two looks were chosen on tuning and development pages only
USUAL_LOOKS = 2
FLOOR = 0.2                      # the lowest score that takes part in joining
SAME_PLACE, OTHER_NAME, INSIDE = 0.5, 0.65, 0.75
MAX_TILES = 400
TRIAL_LONG_SIDES = (900, 1500, 2400, 3800, 6000)
# Usual size of the longer side in metres, for finding the scale of a page. Only pieces whose size varies little.
USUAL_LONG_SIDE = {"chair": 0.52, "toilet": 0.7, "wash_basin": 0.54, "bed_single": 2.0, "bed_double": 2.0, "bathtub": 1.62,
                   "stove": 0.72, "washing_machine": 0.63, "armchair": 0.86, "sofa": 1.85, "fridge": 0.77, "shower": 1.02}

# The shared names of the furniture tool. None: decided by what stands around it (see ``suggest``).
SHARED_IDS = {
    "bed_single": "bed_single", "bed_double": "bed_double", "sofa": "sofa", "sofa_corner": "sofa_corner", "armchair": "armchair",
    "chair": "chair", "table": None, "table_round": None, "storage": None, "toilet": "toilet", "wash_basin": "wash_basin",
    "kitchen_sink": "kitchen_sink", "stove": "stove", "fridge": "fridge", "shower": "shower", "bathtub": "bathtub",
    "washing_machine": "washing_machine", "plant": "plant",
}
# Pieces of the tool that this detector never suggests: on a plan they are a plain box, or look like another piece.
NOT_SUGGESTED = ("bed_double_deck", "night_table", "chest_of_drawers", "dressing_table", "tv_bench", "bookshelf", "kitchen_counter",
                 "laundry_sink", "rug")


@dataclass(frozen=True)
class Find:
    name: str
    score: float
    box: tuple                   # x0, y0, x1, y1 in page pixels
    back: tuple | None = None
    front: tuple | None = None
    cut: tuple = ()              # tile edges that cut this view: left, top, right, bottom


def positions(length, tile=TILE, stride=STRIDE):
    """Tile starts along one side. The last tile ends exactly at the page edge."""
    if length <= tile:
        return [0]
    last = length - tile
    return [*range(0, last, stride), last]


def tiles_of(width, height, stride=STRIDE):
    result = [(x, y) for y in positions(height, stride=stride) for x in positions(width, stride=stride)]
    if len(result) > MAX_TILES:
        raise ValueError(f"The page needs {len(result)} tiles, more than {MAX_TILES}. Check its scale.")
    return result


def too_fine(image, scale):
    """Whether a page would need more tiles than allowed if it had this scale. Then the scale is surely wrong."""
    width, height = (round(side * MODEL_PIXELS_PER_METER / scale) for side in (image.shape[1], image.shape[0]))
    return len(positions(width, stride=STRIDE)) * len(positions(height, stride=STRIDE)) > MAX_TILES


def _overlap(a, b):
    return max(0.0, min(a[2], b[2]) - max(a[0], b[0])) * max(0.0, min(a[3], b[3]) - max(a[1], b[1]))


def _area(box):
    return max(0.0, box[2] - box[0]) * max(0.0, box[3] - box[1])


def _share(a0, a1, b0, b1):
    return max(0.0, min(a1, b1) - max(a0, b0)) / max(1e-6, max(a1, b1) - min(a0, b0))


def join_halves(finds):
    """Put two views together that are cut on facing sides and are one long piece."""
    finds = list(finds)
    changed = True
    while changed:
        changed = False
        for i, a in enumerate(finds):
            for j in range(i + 1, len(finds)):
                b = finds[j]
                if a.name != b.name or not a.cut or not b.cut or not _overlap(a.box, b.box):
                    continue
                for low, high, axis in ((a, b, 0), (b, a, 0), (a, b, 1), (b, a, 1)):
                    near, far = ("left", "right") if axis == 0 else ("top", "bottom")
                    other = 1 - axis
                    if (far in low.cut and near in high.cut and near not in low.cut and far not in high.cut
                            and _share(low.box[other], low.box[other + 2], high.box[other], high.box[other + 2]) >= 0.75):
                        box = (min(a.box[0], b.box[0]), min(a.box[1], b.box[1]), max(a.box[2], b.box[2]), max(a.box[3], b.box[3]))
                        edges = tuple(edge for edge in {*a.cut, *b.cut} if edge not in (near, far))
                        best = a if a.score >= b.score else b
                        finds[i] = replace(best, box=box, cut=edges, score=min(a.score, b.score))
                        del finds[j]
                        changed = True
                        break
                if changed:
                    break
            if changed:
                break
    return finds


def join_views(finds):
    """One find per thing, from the overlapping tiles."""
    whole = [row for row in finds if not row.cut]
    halves = join_halves([row for row in finds if row.cut])
    kept = []
    for row in [*sorted(whole, key=lambda item: -item.score), *sorted(halves, key=lambda item: -item.score)]:
        clash = False
        for other in kept:
            shared = _overlap(row.box, other.box)
            if not shared:
                continue
            same = row.name == other.name
            if iou(row.box, other.box) >= (SAME_PLACE if same else OTHER_NAME):
                clash = True
            elif row.cut and shared >= INSIDE * _area(row.box) and (same or row.score < other.score):
                clash = True
            if clash:
                break
        if not clash:
            kept.append(row)
    return sorted(kept, key=lambda item: (item.box[1], item.box[0]))


def turn_back(find, look, width, height):
    """A find on a turned or mirrored page, put back on the page itself (``width`` x ``height``)."""
    def point(x, y):
        if look == "mirrored":
            return (width - x, y)
        if look == "quarter":            # the page was turned a quarter clockwise
            return (y, height - x)
        return (width - x, height - y)

    if look == "plain":
        return find
    (ax, ay), (bx, by) = point(find.box[0], find.box[1]), point(find.box[2], find.box[3])
    return replace(find, box=(min(ax, bx), min(ay, by), max(ax, bx), max(ay, by)), back=None if find.back is None else point(*find.back),
                   front=None if find.front is None else point(*find.front))


def agree(looks):
    """Join the finds of several looks at one page. The score is the mean over all looks, 0 where a look saw nothing."""
    groups = []
    for index, finds in enumerate(looks):
        for row in sorted(finds, key=lambda item: -item.score):
            best = max(((iou(row.box, group[0].box), number) for number, group in enumerate(groups)
                        if group[0].name == row.name and index not in group[1]), default=(0.0, None))
            if best[0] >= SAME_PLACE:
                groups[best[1]][1][index] = row
            else:
                groups.append((row, {index: row}))
    result = []
    for _first, seen in groups:
        rows = list(seen.values())
        total = sum(row.score for row in rows)
        middle = lambda values: tuple(sum(row.score * value[place] for row, value in zip(rows, values, strict=True)) / total for place in range(len(values[0])))
        pointed = [row for row in rows if row.back is not None]
        best = max(pointed or rows, key=lambda row: row.score)
        result.append(replace(best, score=total / len(looks), box=middle([row.box for row in rows]), cut=()))
    return join_views(result)


def facing(find):
    """Degrees clockwise from "back at the top, front at the bottom", or None without a clear direction."""
    if find.back is None or find.front is None:
        return None
    dx, dy = find.front[0] - find.back[0], find.front[1] - find.back[1]
    if math.hypot(dx, dy) < 0.25 * min(find.box[2] - find.box[0], find.box[3] - find.box[1]):
        return None
    return round(math.degrees(math.atan2(-dx, dy)) % 360, 1)


def straight(angle, tolerance=12.0):
    """Snap a direction to the nearest quarter turn when it is close, as most furniture stands square."""
    if angle is None:
        return None
    nearest = round(angle / 90) * 90
    return float(nearest % 360) if abs(angle - nearest) <= tolerance else angle


def true_size(find):
    """(width along the back, depth) in pixels of the piece itself, which may stand turned inside its box."""
    w, h = find.box[2] - find.box[0], find.box[3] - find.box[1]
    angle = straight(facing(find))
    if angle is None:
        return max(w, h), min(w, h)
    c, s = abs(math.cos(math.radians(angle))), abs(math.sin(math.radians(angle)))
    spread = c * c - s * s
    if abs(spread) > 0.35:
        width, depth = (w * c - h * s) / spread, (h * c - w * s) / spread
    else:                        # near 45 degrees only the distance between the two points tells the depth
        depth = math.hypot(find.front[0] - find.back[0], find.front[1] - find.back[1])
        width = (w - depth * s) / max(c, 1e-6)
    return max(1.0, width), max(1.0, depth)


def usual_scale(finds, least=0.45):
    """Pixels per metre that the sizes of the finds suggest, or None. Uses a weighted median."""
    rows = sorted((max(row.box[2] - row.box[0], row.box[3] - row.box[1]) / USUAL_LONG_SIDE[row.name], row.score)
                  for row in finds if row.name in USUAL_LONG_SIDE and not row.cut and row.score >= least)
    if not rows:
        return None
    half, seen = sum(score for _value, score in rows) / 2, 0.0
    for value, score in rows:
        seen += score
        if seen >= half:
            return value
    return rows[-1][0]


class FurnitureDetector:
    """Holds the model once and reads many pages."""

    LOOKS = ("plain", "quarter", "mirrored", "half")

    def __init__(self, weights, *, device="cpu", expected_sha256=None, batch=8, looks=USUAL_LOOKS, rest=0.0):
        """``rest``: seconds of rest per second of work, for a PC that must not get hot. Times never count the rest."""
        if not 1 <= looks <= len(self.LOOKS):
            raise ValueError(f"looks must be 1 to {len(self.LOOKS)}")
        weights = Path(weights)
        if not weights.is_file():
            raise FileNotFoundError("The furniture weights are not on this PC.")
        self.sha256 = hashlib.sha256(weights.read_bytes()).hexdigest()
        if expected_sha256 and self.sha256 != expected_sha256:
            raise ValueError("These are not the furniture weights that were measured.")
        from ultralytics import YOLO
        from ultralytics.utils import checks

        checks.AUTOINSTALL = False
        self.model = YOLO(str(weights))
        if tuple(self.model.names[index] for index in sorted(self.model.names)) != CLASSES:
            raise ValueError("The weights belong to other classes.")
        self.device, self.batch, self.looks, self.rest, self.rested = device, batch, self.LOOKS[:looks], rest, 0.0

    def see(self, image, factor):
        """Joined finds of one page at one scale, from every look."""
        height, width = image.shape[:2]
        turned = {"plain": lambda: image, "quarter": lambda: cv2.rotate(image, cv2.ROTATE_90_CLOCKWISE), "mirrored": lambda: cv2.flip(image, 1),
                  "half": lambda: cv2.rotate(image, cv2.ROTATE_180)}
        answers = [[turn_back(row, look, width, height) for row in join_views(self.views(turned[look](), factor))] for look in self.looks]
        return answers[0] if len(answers) == 1 else agree(answers)

    def views(self, image, factor, *, stride=STRIDE, floor=FLOOR):
        """Raw finds of every tile, in page pixels."""
        height, width = image.shape[:2]
        size = (max(1, round(width * factor)), max(1, round(height * factor)))
        page = image if size == (width, height) else cv2.resize(image, size, interpolation=cv2.INTER_AREA if factor < 1 else cv2.INTER_CUBIC)
        spots = tiles_of(size[0], size[1], stride)
        result = []
        for start in range(0, len(spots), self.batch):
            group = spots[start:start + self.batch]
            tiles = []
            for x, y in group:
                tile = page[y:y + TILE, x:x + TILE]
                if tile.shape[:2] != (TILE, TILE):
                    tile = cv2.copyMakeBorder(tile, 0, TILE - tile.shape[0], 0, TILE - tile.shape[1], cv2.BORDER_CONSTANT, value=(255, 255, 255))
                tiles.append(np.ascontiguousarray(tile))
            before = time.perf_counter()
            answers = self.model.predict(tiles, imgsz=TILE, conf=floor, iou=0.6, max_det=300, device=self.device, verbose=False, batch=len(tiles))
            if self.rest:
                pause = (time.perf_counter() - before) * self.rest
                time.sleep(pause)
                self.rested += pause
            for (x, y), answer in zip(group, answers, strict=True):
                boxes = answer.boxes.cpu().numpy()
                points = answer.keypoints.data.cpu().numpy() if answer.keypoints is not None else np.zeros((len(boxes), 2, 3))
                for box, score, name, ends in zip(boxes.xyxy, boxes.conf, boxes.cls, points, strict=True):
                    result.append(self._find(box, float(score), CLASSES[int(name)], ends, x, y, size, factor))
        return result

    @staticmethod
    def _find(box, score, name, ends, x, y, size, factor):
        edge = 3.0
        cut = []
        if box[0] <= edge and x > 0:
            cut.append("left")
        if box[1] <= edge and y > 0:
            cut.append("top")
        if box[2] >= TILE - edge and x + TILE < size[0]:
            cut.append("right")
        if box[3] >= TILE - edge and y + TILE < size[1]:
            cut.append("bottom")
        limit = lambda value, off, top: float(min(max(value + off, 0.0), top) / factor)
        placed = (limit(box[0], x, size[0]), limit(box[1], y, size[1]), limit(box[2], x, size[0]), limit(box[3], y, size[1]))
        back = front = None
        if len(ends) == 2 and min(ends[0][2], ends[1][2]) >= 0.5:
            back, front = ((float(point[0] + x) / factor, float(point[1] + y) / factor) for point in ends)
        return Find(name, score, placed, back, front, tuple(cut))

    def find_scale(self, image):
        """Pixels per metre of a page whose scale nobody has given, or None when nothing tells it.

        Large pieces count more than small ones: a page that is enlarged too much shows many small
        signs that look like chairs, but hardly a bed, a sofa or a table.
        """
        longest = max(image.shape[:2])
        best = None
        for goal in TRIAL_LONG_SIDES:
            factor = goal / longest
            if factor > 4.0:
                continue
            finds = join_views(self.views(image, factor, stride=TILE - 128, floor=0.4))
            scale = usual_scale(finds)
            if scale is None or too_fine(image, scale):
                continue
            seen = scale * factor             # pixels per metre as the model saw it
            fit = math.exp(-(math.log(seen / MODEL_PIXELS_PER_METER) / 0.55) ** 2)
            sure = [row for row in finds if row.score >= 0.5]
            if fit * sum(row.score for row in sure) < 1.0:       # too little to tell
                continue
            value = fit * sum(row.score * math.sqrt(max(row.box[2] - row.box[0], row.box[3] - row.box[1])) for row in sure)
            if best is None or value > best[0]:
                best = (value, scale)
        return best[1] if best else None

    def find(self, image, *, pixels_per_meter=None, threshold=THRESHOLD):
        """Return ``(finds, details)`` for one BGR page."""
        started = time.perf_counter() - self.rested
        given = pixels_per_meter is not None
        scale = pixels_per_meter if given else self.find_scale(image)
        details = {"scale_given": given, "pixels_per_meter": None if scale is None else round(scale, 2)}
        if scale is None:
            return [], {**details, "seconds": round(time.perf_counter() - self.rested - started, 3), "tiles": 0}
        factor = MODEL_PIXELS_PER_METER / scale
        finds = [row for row in self.see(image, factor) if row.score >= threshold]
        tiles = len(tiles_of(round(image.shape[1] * factor), round(image.shape[0] * factor))) * len(self.looks)
        return finds, {**details, "seconds": round(time.perf_counter() - self.rested - started, 3), "tiles": tiles}


# ---------------------------------------------------------------- suggestions for the furniture tool


def _gap(a, b):
    """Distance between two boxes, 0 when they touch or overlap."""
    return math.hypot(max(0.0, a[0] - b[2], b[0] - a[2]), max(0.0, a[1] - b[3], b[1] - a[3]))


def suggest(finds, pixels_per_meter):
    """Name every find as a piece of the furniture tool; a table takes the chairs that stand at it.

    The rules are plain distances and counts, so a Designer can follow them:
    - a chair belongs to the nearest table within 45 cm;
    - 1 chair: a desk; 2 to 4: a dining set for four; 5 or 6: for six; 7 or more: a meeting table;
      a round table with chairs: a round dining set;
    - a table without chairs is a coffee table within 1.2 m of a sofa or an armchair, else a side
      table when it is small, else a meeting table when it is 1.8 m or longer, else a desk;
    - a storage unit is a wardrobe within 4 m of a bed, else a filing cabinet.
    """
    tables = [row for row in finds if row.name in ("table", "table_round")]
    seats = [row for row in finds if row.name in ("sofa", "sofa_corner", "armchair")]
    beds = [row for row in finds if row.name in ("bed_single", "bed_double")]
    around = {id(row): [] for row in tables}
    taken = set()
    for chair in (row for row in finds if row.name == "chair"):
        near = min(tables, key=lambda row: _gap(chair.box, row.box), default=None)
        if near is not None and _gap(chair.box, near.box) <= 0.45 * pixels_per_meter:
            around[id(near)].append(chair)
            taken.add(id(chair))
    result = []
    for row in finds:
        if id(row) in taken:
            continue
        parts = [row]
        name = SHARED_IDS[row.name]
        if row.name in ("table", "table_round"):
            chairs = around[id(row)]
            parts += chairs
            longest = max(row.box[2] - row.box[0], row.box[3] - row.box[1]) / pixels_per_meter
            if chairs and row.name == "table_round":
                name = "dining_set_round"
            elif chairs:
                name = "desk_with_chair" if len(chairs) == 1 else "dining_set_4" if len(chairs) <= 4 else "dining_set_6" if len(chairs) <= 6 else "meeting_table"
            elif any(_gap(row.box, seat.box) <= 1.2 * pixels_per_meter for seat in seats):
                name = "coffee_table"
            else:
                name = "side_table" if longest < 0.75 else "meeting_table" if longest >= 1.8 else "desk_with_chair" if row.name == "table" else "side_table"
        elif row.name == "storage":
            name = "wardrobe" if any(_gap(row.box, bed.box) <= 4.0 * pixels_per_meter for bed in beds) else "filing_cabinet"
        box = (min(part.box[0] for part in parts), min(part.box[1] for part in parts), max(part.box[2] for part in parts), max(part.box[3] for part in parts))
        width, depth = true_size(row)
        result.append({"piece": name, "score": round(min(part.score for part in parts), 3), "box": tuple(round(value, 1) for value in box),
                       "angle": straight(facing(row)), "width_meters": round(width / pixels_per_meter, 2), "depth_meters": round(depth / pixels_per_meter, 2),
                       "chairs": len(parts) - 1})
    return result


COLOURS = {name: tuple(int(value) for value in cv2.cvtColor(np.uint8([[[int(index * 180 / len(CLASSES)), 230, 200]]]), cv2.COLOR_HSV2BGR)[0, 0])
           for index, name in enumerate(CLASSES)}


def draw_finds(image, finds, *, numbers=False, zoom=1.0):
    """A copy of the page with every find drawn on it, and an arrow from back to front."""
    picture = cv2.resize(image, None, fx=zoom, fy=zoom, interpolation=cv2.INTER_CUBIC if zoom > 1 else cv2.INTER_AREA) if zoom != 1.0 else image.copy()
    thick = max(1, round(max(picture.shape[:2]) / 1400))
    letter = max(0.36, max(picture.shape[:2]) / 4200)
    for index, row in enumerate(finds):
        x0, y0, x1, y1 = (int(round(value * zoom)) for value in row.box)
        cv2.rectangle(picture, (x0, y0), (x1, y1), COLOURS[row.name], thick, cv2.LINE_AA)
        if facing(row) is not None:
            cv2.arrowedLine(picture, tuple(int(value * zoom) for value in row.back), tuple(int(value * zoom) for value in row.front), COLOURS[row.name], thick,
                            cv2.LINE_AA, tipLength=0.3)
        text = f"{index} {row.name}" if numbers else f"{row.name} {row.score:.2f}"
        cv2.putText(picture, text, (x0, max(10, y0 - 3)), cv2.FONT_HERSHEY_SIMPLEX, letter, (255, 255, 255), thick + 2, cv2.LINE_AA)
        cv2.putText(picture, text, (x0, max(10, y0 - 3)), cv2.FONT_HERSHEY_SIMPLEX, letter, COLOURS[row.name], thick, cv2.LINE_AA)
    return picture


def read_page(path):
    """A page as BGR, turned the way the camera meant it."""
    from PIL import Image, ImageOps

    with Image.open(path) as opened:
        return np.asarray(ImageOps.exif_transpose(opened).convert("RGB"))[:, :, ::-1].copy()


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("page", type=Path)
    parser.add_argument("--weights", type=Path, required=True)
    parser.add_argument("--pixels-per-meter", type=float, help="The plan's scale, when it is known.")
    parser.add_argument("--threshold", type=float, default=THRESHOLD)
    parser.add_argument("--device", default="cpu")
    parser.add_argument("--looks", type=int, default=USUAL_LOOKS, help="1 to 4: also look at the page turned and mirrored, and average. Slower.")
    parser.add_argument("--rest", type=float, default=0.0, help="Seconds of rest per second of work, so the PC stays cool.")
    parser.add_argument("--picture", type=Path, help="Write the page with the finds drawn on it.")
    args = parser.parse_args(argv)
    if args.pixels_per_meter is not None and not 5 <= args.pixels_per_meter <= 2000:
        parser.error("pixels-per-meter must be 5 to 2000")
    detector = FurnitureDetector(args.weights, device=args.device, looks=args.looks, rest=args.rest)
    image = read_page(args.page)
    finds, details = detector.find(image, pixels_per_meter=args.pixels_per_meter, threshold=args.threshold)
    pieces = suggest(finds, details["pixels_per_meter"]) if finds else []
    print(json.dumps({**details, "finds": [{**asdict(row), "facing": facing(row)} for row in finds], "suggestions": pieces}, indent=1))
    if args.picture:
        cv2.imwrite(str(args.picture), draw_finds(image, finds))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""Suggests doors and windows on a scanned drawing. Rules only, along the walls that are already known.

A door is a quarter circle with its open leaf: its middle and its shut end lie on a wall, and the space
it turns through is empty. A window is a hollow piece of a filled wall: both faces go on as thin lines.
This runs last and only adds suggestions, so walls, devices and wires stay exactly as they were.
"""
import math

import cv2
import numpy as np

from .candidate import CandidateCollection, OpeningCandidate, PixelPoint

VERSION = 'wall-openings-v1'
# More wall lines than this are desks, ceilings or grids read as walls. It also bounds the time.
MAXIMUM_WALLS = 90
MAXIMUM_OPENINGS = 200
INK, FAINT_INK = 60, 28  # how much darker than the paper around it
ARC = np.radians(np.arange(6, 58, 3.5))
FINE_ARC = np.radians(np.arange(5, 86, 1.5))
INSIDE = np.radians(np.arange(9, 56, 6))
LEAF_TURNS = np.radians(np.arange(58, 93, 3))
BEFORE_ARC = np.radians(np.arange(16, 62, 4))
AFTER_ARC = np.radians(np.arange(12, 50, 4))
WELL_AFTER_ARC = np.radians(np.arange(20, 54, 4))


def _ink(rgb):
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    paper = cv2.medianBlur(cv2.resize(gray, None, fx=.25, fy=.25, interpolation=cv2.INTER_AREA), 31)
    paper = cv2.resize(paper, (gray.shape[1], gray.shape[0]), interpolation=cv2.INTER_LINEAR)
    darker = np.where(paper > 120, paper, 235).astype(np.int16) - gray.astype(np.int16)
    return darker > INK, darker > FAINT_INK


def _look(field, x, y, outside):
    xi, yi = np.rint(x).astype(int), np.rint(y).astype(int)
    inside = (xi >= 0) & (yi >= 0) & (xi < field.shape[1]) & (yi < field.shape[0])
    return np.where(inside, field[np.clip(yi, 0, field.shape[0] - 1), np.clip(xi, 0, field.shape[1] - 1)], outside)


def _runs(flags):
    edges = np.flatnonzero(np.diff(np.r_[0, np.asarray(flags, np.int8), 0]))
    return list(zip(edges[::2], edges[1::2]))


class _Drawing:
    def __init__(self, rgb):
        self.ink, self.faint = _ink(rgb)
        self.to_ink = cv2.distanceTransform((~self.ink).astype(np.uint8), cv2.DIST_L2, 3)
        self.depth = cv2.distanceTransform(self.ink.astype(np.uint8), cv2.DIST_L2, 3)

    def touches(self, x, y, reach):
        return _look(self.to_ink, x, y, 99) <= reach


class _Line:
    """Places on a wall: `along` it from its start, and `across` it to the right."""
    def __init__(self, wall):
        self.id, self.a, self.b, self.thickness = wall
        self.length = math.dist(self.a, self.b)
        self.u = (self.b[0] - self.a[0]) / self.length, (self.b[1] - self.a[1]) / self.length

    def at(self, along, across):
        return (self.a[0] + self.u[0] * along - self.u[1] * across,
                self.a[1] + self.u[1] * along + self.u[0] * across)

    def way(self, turn, forward, side):
        c, s = np.cos(turn) * forward, np.sin(turn) * side
        return self.u[0] * c - self.u[1] * s, self.u[1] * c + self.u[0] * s


def _doors(drawing, line, widths):
    thick, length, found = line.thickness, line.length, []
    more = int(widths[-1] * 2.6) + 2
    xs = np.arange(-more, int(length) + more + 1)
    rows = np.arange(-thick / 2 - 1, thick / 2 + 1.01, max(1., thick / 8))
    strip = _look(drawing.ink, *line.at(xs[None], rows[:, None]), False)
    total = np.pad(np.cumsum(strip, axis=1), ((0, 0), (1, 0)))
    ink_in = lambda low, high: total[:, np.clip(high, 0, len(xs))] - total[:, np.clip(low, 0, len(xs))]
    for r in widths:
        reach = max(1.5, r * .032)
        places = np.arange(-r * 1.3, length + r * 1.3, max(1., r * .03))
        index = np.rint(places).astype(int) + more
        for forward in (1, -1):
            low, high = (index + int(round(edge)) for edge in sorted((.12 * r * forward, .88 * r * forward)))
            lines = ink_in(low, high + 1) / np.maximum(1, high + 1 - low)
            closed, filled = lines.max(0), (lines > .5).mean(0)  # a threshold is a line or two, a wall fills it

            def jamb(way, start):
                edge = sorted((start + .03 * r * way, start + .2 * r * way))
                return (ink_in(index + math.floor(edge[0]), index + math.ceil(edge[1]) + 1) > 0).mean(0)
            jambs = np.minimum(jamb(-forward, 0), jamb(forward, forward * r))
            keep = np.flatnonzero((filled <= .5) & (jambs >= np.where(closed > .5, .8, .3)))
            if not len(keep): continue
            for across in np.arange(-thick / 2 - 1, thick / 2 + 1.01, max(1.5, thick / 6)):
                for side in (1, -1):
                    for hinge, *score in _swings(drawing, line, r, reach, places[keep], closed[keep], across, forward, side):
                        found.append(_door(line, r, hinge, across, forward, side, *score, jambs[keep]))
    return found


def _door(line, r, hinge, across, forward, side, place, turned, score, jambs):
    x, y = line.at(hinge, across)
    dx, dy = line.way(turned, forward, side)
    return dict(kind='door', span=(hinge, hinge + forward * r), score=score + jambs[place] * .3, line=line,
                swing=('start' if forward > 0 else 'end') + ('_right' if side > 0 else '_left'),
                hinge=(float(x), float(y)), tip=(float(x + r * dx), float(y + r * dy)))


def _swings(drawing, line, r, reach, places, closed, across, forward, side):
    """The places where a door of width r hangs, tested from the cheapest rule to the dearest."""
    hx, hy = line.at(places, across)
    way = lambda turn: line.way(turn, forward, side)
    ink_on = lambda where, dx, dy: drawing.touches(hx[where, None] + dx, hy[where, None] + dy, reach)
    dx, dy = way(ARC)
    good = np.flatnonzero(ink_on(np.arange(len(places)), r * dx, r * dy).mean(1) >= .6)
    if not len(good): return
    # The open leaf is a line from the hinges that stops where the arc ends.
    dx, dy = way(LEAF_TURNS); t = np.linspace(.12, .97, 18) * r
    leaf = drawing.touches(hx[good, None, None] + t * dx[:, None], hy[good, None, None] + t * dy[:, None], reach).mean(2)
    turned, leaf = LEAF_TURNS[leaf.argmax(1)], leaf.max(1)
    dx, dy = way(turned); t = np.linspace(1.1, 1.28, 6) * r
    ok = (leaf >= .9) & (ink_on(good, t * dx[:, None], t * dy[:, None]).mean(1) < .4)
    good, turned, leaf = good[ok], turned[ok], leaf[ok]
    if not len(good): return
    # The arc may be dashed, but has no long gap: never 7 looks of 1.5 degrees in a row without ink.
    dx, dy = way(FINE_ARC)
    arc = ink_on(good, r * dx, r * dy) | (FINE_ARC[None] > turned[:, None] - np.radians(4))
    blank = np.pad(np.cumsum(~arc, axis=1), ((0, 0), (1, 0)))
    # It is a thin line, not the edge of a filled shape or a heavy symbol.
    depth = _look(drawing.depth, hx[good, None] + r * dx, hy[good, None] + r * dy, 0)
    depth = np.where(FINE_ARC[None] > turned[:, None], 0, depth)
    thin = depth.sum(1) / np.maximum(1, (depth > 0).sum(1)) <= max(1.7, r * .035)
    # A circle goes on past the wall or past the leaf; the arc of a door stops at both.
    before = way(-(BEFORE_ARC + np.arcsin(min(1, (line.thickness + 3) / r)) * .5)); after = way(turned[:, None] + AFTER_ARC)
    wide = way(turned[:, None] + WELL_AFTER_ARC)  # a circle that is not quite round this hinge
    wide = drawing.touches(hx[good, None] + r * wide[0], hy[good, None] + r * wide[1], reach * 2 + 2).mean(1) >= .8
    stops = (ink_on(good, r * before[0], r * before[1]).mean(1) < .4) & (ink_on(good, r * after[0], r * after[1]).mean(1) < .4) & ~wide
    ok = ((blank[:, 7:] - blank[:, :-7]).max(1) < 7) & thin & stops
    good, turned, leaf, arc = good[ok], turned[ok], leaf[ok], arc[ok]
    if not len(good): return
    # A door turns through free space. Lines there mean a grid, a hatch or a letter.
    dx, dy = way(INSIDE); t = np.linspace(.25, .86, 12) * r
    clear = np.multiply.outer(t, np.sin(INSIDE)).ravel() > line.thickness / 2 + abs(across) + 2
    if not clear.any(): return
    busy = (_look(drawing.to_ink, hx[good, None] + np.multiply.outer(t, dx).ravel()[clear], hy[good, None] + np.multiply.outer(t, dy).ravel()[clear], 0) <= 1.2).mean(1)
    dx, dy = way(ARC); outside = ink_on(good, r * 1.14 * dx, r * 1.14 * dy).mean(1)
    for place, turn, share, solid, full, beyond in zip(good, turned, leaf, arc.mean(1), busy, outside):
        if full > .04 or beyond > .34 or solid < .55 or solid < .9 and closed[place] > .2: continue
        yield places[place], place, turn, float(solid + share - closed[place] * .5 - full)


def _windows(drawing, line, low, high):
    thick, length, found = line.thickness, line.length, []
    reach, more = int(thick * 1.2 + 5), int(high + thick * 2)
    xs, ys = np.arange(-more, int(length) + more + 1), np.arange(-reach, reach + 1)
    where = line.at(xs[None], ys[:, None])
    strip, pale = _look(drawing.ink, *where, False), _look(drawing.faint, *where, False)
    # How far the filled wall reaches to both sides of the middle line, at every place.
    middle, end = strip[reach - 1:reach + 2].all(0), np.zeros((1, len(xs)), bool)
    up = np.where(middle, np.argmin(np.vstack([strip[reach::-1], end]), axis=0), 0)
    down = np.where(middle, np.argmin(np.vstack([strip[reach:], end]), axis=0), 0)
    fills = [run for run in _runs((up + down) >= max(5, thick * .5)) if run[1] - run[0] >= max(4, thick * .4)]
    near = cv2.dilate(pale.astype(np.uint8), np.ones((3, 1), np.uint8)).astype(bool)  # a line may lean by a pixel
    for (a0, a1), (b0, b1) in zip(fills, fills[1:]):
        if not low <= b0 - a1 <= high: continue
        if xs[a1] < 0 or xs[b0] > length:  # past the end of this wall, only right beside it and in a real wall
            if not (-2 <= xs[a1] - 2 <= length or -2 <= xs[b0] + 2 <= length) or min(a1 - a0, b1 - b0) < thick: continue
        sides = [(np.median(reachs[max(a0, a1 - 12):a1]), np.median(reachs[b0:min(b1, b0 + 12)])) for reachs in (up, down)]
        top, bottom = (int(np.mean(side)) for side in sides)
        if max(sides[0]) + max(sides[1]) > 1.6 * (min(sides[0]) + min(sides[1])) + 2 or top + bottom < 6: continue
        inside = slice(a1 + 2, b0 - 2)
        face = lambda row: near[max(0, reach + row - 2):reach + row + 3, inside].mean(1).max(initial=0)
        faces, glass = min(face(-top), face(bottom)), pale[reach - top + 2:reach + bottom - 1, inside]
        if faces < .88 or not glass.size or glass.mean() > .4: continue
        found.append(dict(kind='window', span=(float(xs[a1]), float(xs[b0])), score=float(1.5 + faces - glass.mean()), line=line, swing=None))
    return found


def _maybe_door(drawing, line, span):
    """Part of a door swing beside a hollow piece of wall: too little to call it a door, too much for a window."""
    width = span[1] - span[0]
    for r in np.arange(.78, 1.06, .04) * width:
        for hinge, forward in ((span[0], 1), (span[0] + width - r, 1), (span[1], -1), (span[0] + r, -1)):
            for side in (1, -1):
                for across in (-line.thickness / 2, 0, line.thickness / 2):
                    x, y = line.at(hinge, across); dx, dy = line.way(FINE_ARC, forward, side)
                    if drawing.touches(x + r * dx, y + r * dy, max(1.5, r * .032)).mean() >= .7: return True
    return False


def _leaf_is_wall(door, lines):
    """Whether the "leaf" is really a piece of another wall that goes on past its tip."""
    (hx, hy), (tx, ty) = door['hinge'], door['tip']
    for line in lines:
        if line is door['line']: continue
        off = max(abs((x - line.a[0]) * line.u[1] - (y - line.a[1]) * line.u[0]) for x, y in ((tx, ty), ((hx + tx) / 2, (hy + ty) / 2)))
        if off > max(3, line.thickness * .5): continue
        hinge, tip = ((x - line.a[0]) * line.u[0] + (y - line.a[1]) * line.u[1] for x, y in ((hx, hy), (tx, ty)))
        if all(-2 <= place <= line.length + 2 for place in (tip + (tip - hinge) * .3, (hinge + tip) / 2)): return True
    return False


def find_openings(rgb, walls, blocked=()):
    """Doors and windows on `walls`, given as (id, start, end, thickness). Nothing inside a `blocked` box."""
    lines = [_Line((wid, a, b, max(3., thick))) for wid, a, b, thick in walls if math.dist(a, b) >= 6]
    if not lines or len(lines) > MAXIMUM_WALLS: return []
    drawing, size = _Drawing(rgb), max(rgb.shape[:2])
    widths, largest = [max(14, size * .012)], size * .09
    while widths[-1] < largest: widths.append(widths[-1] + max(1., widths[-1] * .04))
    found = []
    for line in lines:
        found += [door for door in _doors(drawing, line, widths) if not _leaf_is_wall(door, lines)]
        found += _windows(drawing, line, max(12, line.thickness * 1.5, size * .012), size * .15)
    kept = []
    for item in sorted(found, key=lambda item: (item['kind'] != 'door', -item['score'])):
        start, end = sorted(item['span'])
        item.update(start=item['line'].at(start, 0), end=item['line'].at(end, 0), width=end - start)
        x, y = item['middle'] = [(one + other) / 2 for one, other in zip(item['start'], item['end'])]
        if any(left <= x <= left + wide and above <= y <= above + tall for left, above, wide, tall in blocked): continue
        same = next((k for k in kept if math.dist(item['middle'], k['middle']) <= .55 * max(item['width'], k['width'])), None)
        # An open leaf that was read as a wall gives the same door again. The longer wall is the real one.
        same = same or item['kind'] == 'door' and next((k for k in kept if k['kind'] == 'door'
            and math.dist(item['tip'], k['shut']) < .3 * k['width'] and math.dist(item['hinge'], k['hinge']) < .3 * k['width']), None)
        if item['kind'] == 'door': item['shut'] = item['line'].at(item['span'][1], 0)
        if not same: kept.append(item)
        elif item['kind'] == same['kind'] == 'door' and item['line'].length > 1.5 * same['line'].length and item['line'] is not same['line']:
            kept[next(i for i, k in enumerate(kept) if k is same)] = item
    # Doors on one drawing are about equally wide. One far wider is something else.
    doors = sorted(item['width'] for item in kept if item['kind'] == 'door')
    if len(doors) >= 3: kept = [item for item in kept if item['kind'] != 'door' or item['width'] <= 2.2 * doors[(len(doors) - 1) // 2]]
    for item in kept:
        if item['kind'] == 'window' and _maybe_door(drawing, item['line'], item['span']): item['kind'] = 'unknown'
    return kept


def with_openings(payload, rgb):
    """The same payload with suggested doors and windows. Everything else in it is untouched."""
    if payload.openings.items or not payload.walls.items: return payload
    plane, walls = payload.source_plane, {wall.id: wall for wall in payload.walls.items}
    found = find_openings(rgb, [(w.id, (w.start.x, w.start.y), (w.end.x, w.end.y), w.estimated_thickness_pixels or 8) for w in walls.values()],
        [(s.bounds.x, s.bounds.y, s.bounds.width, s.bounds.height) for s in payload.symbols.items if s.bounds])
    point = lambda at: PixelPoint(x=round(min(max(float(at[0]), 0), plane.width_pixels), 4), y=round(min(max(float(at[1]), 0), plane.height_pixels), 4))
    items = []
    if len(found) > MAXIMUM_OPENINGS: return payload  # not a floor plan
    for item in found:
        start, end = point(item['start']), point(item['end'])
        if start != end:
            items.append(OpeningCandidate(id=f'opening-{len(items) + 1:04d}', opening_type=item['kind'], start=start, end=end,
                wall_ref=item['line'].id, swing=item['swing'], evidence_refs=walls[item['line'].id].evidence_refs, ambiguity='ambiguous'))
    openings = CandidateCollection(state='completed' if items else 'empty', items=tuple(items))
    return type(payload).model_validate(payload.model_copy(update={'openings': openings}).model_dump())

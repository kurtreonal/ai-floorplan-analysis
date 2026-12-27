"""Devices the placement rules ask for on one plan (T6.2), and the rules about one placed device (T6.3).
A person accepts or removes each suggested device.

Reads the active rules and the rooms, walls, doors and devices the Designer sees, and saves nothing. The
proposals stand in a list of their own in the draft, so the material list, the wires, an approval and the
Client never see one before it was accepted. Without rules there are no proposals: no number comes from here.
"""
import math
from types import SimpleNamespace

from app.geometry import placement
from app.models import SymbolLegend
from app.models.placement_rule_set import PlacementRuleSet
from app.services import placement_rule_service
from app.services.interpretation_records import PlanInterpretationError, _authorized_run, _candidate, _routing_context
from app.services.layout_materials import LABELS, device_allowed, device_layout, layout_values
from sqlalchemy import select

MOST = 500  # proposals in one answer; more could not be checked by a person anyway


def _live(items):
    return [item for item in items if item.disposition != 'rejected']


def _xy(point):
    return float(point.x), float(point.y)


def rule_reference(version, rule):
    """What a proposal says about where it comes from."""
    return {'version': version, **{key: rule[key] for key in ('id', 'description', 'source', 'status')}}


def rule_rooms(rule, rooms):
    """The rooms a rule is about: those with one of its words in their name, or every room."""
    words = [word.casefold() for word in rule['parameters'].get('rooms') or []]
    return [room for room in rooms if not words or any(word in (room.name or '').casefold() for word in words)]


def device_problem(legend, layout):
    """Why a plan cannot get this device, or nothing."""
    if legend is None or not legend.is_active:
        return 'This device was turned off in the symbol legends.'
    if not device_allowed(legend.name, layout):
        shown = ' and '.join(LABELS[value].lower() for value in layout_values(layout))
        return f'This plan shows the {shown}. This device belongs to the {LABELS[device_layout(legend.name)].lower()}.'
    return None


class _Plan:
    """The plan as the rules see it, with the devices proposed so far."""

    def __init__(self, payload, scale, page, names):
        self.scale, self.names = scale, names
        # Closer than this, a room's outline and a wall are the same line.
        self.reach = scale * .25 if scale else max(page) * .01
        self.mark = max(page) * .02  # about the size of a device on the drawing
        self.rooms = _live(payload.rooms)
        self.outlines = {room.id: [_xy(point) for point in room.boundary] for room in self.rooms}
        self.walls = [(_xy(wall.start), _xy(wall.end), self._thickness(wall) / 2) for wall in _live(payload.walls)]
        doors = [item for item in _live(payload.openings) if item.kind == 'door']
        self.doors = [(_xy(door.points[0]), _xy(door.points[-1]), (door.swing or 'start_left').startswith('end'))
                      for door in doors if door.disposition != 'unresolved']
        self.unanswered = [(_xy(door.points[0]), _xy(door.points[-1])) for door in doors if door.disposition == 'unresolved']
        self.widest = max((half for _, _, half in self.walls), default=0)
        self.sides, self.devices = {}, []
        for symbol in _live(payload.symbols):
            self.add(symbol.symbol_legend_id, _xy(symbol.center))

    def _thickness(self, wall):
        if self.scale and wall.thickness_meters:
            return float(wall.thickness_meters) * self.scale
        return float(wall.estimated_thickness_pixels or 12)

    def add(self, legend_id, point, room=None):
        self.devices.append((self.names.get(legend_id), point, room or self._room_of(point)))

    def _room_of(self, point):
        """The room a device is in. One in the middle of a wall belongs to the closest room."""
        for identity, outline in self.outlines.items():
            if placement.inside(point, outline):
                return identity
        near = [(min(_to_line(point, a, b) for a, b in zip(outline, outline[1:] + outline[:1])), identity)
                for identity, outline in self.outlines.items()]
        away, identity = min(near, default=(math.inf, None))
        return identity if away <= self.reach + self.widest else None

    def in_room(self, legend_id, room):
        name = self.names.get(legend_id)
        return [point for kind, point, place in self.devices if place == room.id and kind == name]

    def room_walls(self, room):
        if room.id not in self.sides:
            outline, slack = self.outlines[room.id], self.reach + self.widest
            low = [min(p[axis] for p in outline) - slack for axis in (0, 1)]
            high = [max(p[axis] for p in outline) + slack for axis in (0, 1)]
            walls = [wall for wall in self.walls if all(
                min(wall[0][axis], wall[1][axis]) <= high[axis] and max(wall[0][axis], wall[1][axis]) >= low[axis] for axis in (0, 1))]
            doorways = [(start, end, self.widest) for start, end, *_ in self.doors + self.unanswered]
            self.sides[room.id] = placement.RoomWalls(outline, walls, doorways, self.reach + self.widest)
        return self.sides[room.id]

    def free(self, point):
        return all(placement.distance(point, other) >= self.mark for _, other, _ in self.devices)


def _to_line(point, a, b):
    length = placement.distance(a, b)
    t = 0 if not length else max(0, min(1, ((point[0] - a[0]) * (b[0] - a[0]) + (point[1] - a[1]) * (b[1] - a[1])) / length ** 2))
    return placement.distance(point, (a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])))


def _without(points, present):
    """The places that are left when each device that is already there takes the closest one."""
    points = list(points)
    for device in present:
        if points:
            points.remove(min(points, key=lambda point: placement.distance(point, device)))
    return points


def _on_ceiling(plan, room, count, present):
    outline, result = plan.outlines[room.id], []
    for point in _without(placement.ceiling_points(outline, count), present):
        # Another kind of device can be in the middle of the room already: go next to it.
        near = (((point[0] + plan.mark * ring * x, point[1] + plan.mark * ring * y))
                for ring in range(1, 5) for x, y in ((1, 0), (-1, 0), (0, 1), (0, -1)))
        result.append(point if plan.free(point) else next(
            (spot for spot in near if placement.inside(spot, outline) and plan.free(spot)), point))
    return result


def _on_walls(plan, walls, places):
    """The points of these places. All of them move along the walls together until none covers another device."""
    first = None
    for step in range(max(1, int(walls.length / len(places) / plan.mark))) if places else ():
        points = [walls.point((place + step * plan.mark) % walls.length) for place in places]
        if None in points:
            continue
        first = first or points
        if all(plan.free(point) for point in points):
            return points
    return first or []


def _rule_points(plan, rule, rooms):
    """The points in each room, and what someone should know about the rooms without any."""
    parameters, kind, legend_id = rule['parameters'], rule['kind'], rule['parameters']['symbol_legend_id']
    found, bare, blocked, doors, waiting = [], [], 0, 0, 0
    for room in rooms:
        present = plan.in_room(legend_id, room)
        if kind in ('per_room', 'per_area'):
            count = parameters['count'] if kind == 'per_room' else math.ceil(
                placement.area(plan.outlines[room.id]) / plan.scale ** 2 / parameters['square_meters'] - 1e-9)
            if parameters['place'] == 'ceiling':
                points = _on_ceiling(plan, room, min(count, MOST), present)
            else:
                walls = plan.room_walls(room)
                if not walls.length:
                    bare.append(room); continue
                points = _without(_on_walls(plan, walls, walls.even(min(count, MOST))), present)
        elif kind == 'wall_spacing':
            walls = plan.room_walls(room)
            if not walls.length:
                bare.append(room); continue
            most = parameters['meters'] * plan.scale
            taken = [near[0] for near in map(walls.nearest, present) if near[1] <= plan.reach + plan.widest]
            points = [walls.point(at) for at in walls.spaced(taken, most)] if taken else _on_walls(plan, walls, walls.spaced([], most))
        else:
            walls, points = plan.room_walls(room), []
            waiting += sum(any(walls.door_on(side, *door) for side in walls.sides) for door in plan.unanswered)
            away = parameters['meters'] * plan.scale
            for door in plan.doors:
                point = walls.beside(door, away)
                if point is None:
                    continue
                doors += 1
                start, end, _ = door
                if any(min(placement.distance(device, start), placement.distance(device, end))
                       <= away + placement.distance(start, end) for device in present):
                    continue
                if point:
                    points.append(point)
                else:
                    blocked += 1
        for point in points:
            if point is not None:
                plan.add(legend_id, point, room.id)
                found.append(point)
    notes = []
    if bare:
        notes.append(f'No wall was found around {_names(bare)}.')
    if kind == 'beside_door':
        if waiting:
            notes.append('Some suggested doors have no answer yet. Answer them, then ask again.')
        elif not doors:
            notes.append('None of these rooms has a door.')
        if blocked:
            notes.append(f'{blocked} {"door has" if blocked == 1 else "doors have"} no wall at that distance.')
    if not found and not notes:
        notes.append('The plan already has them.')
    return found, notes


def _names(rooms):
    names = sorted({room.name for room in rooms if room.name})
    without = sum(not room.name for room in rooms)
    if without:
        names.append(f'{without} {"room" if without == 1 else "rooms"} without a name')
    return names[0] if len(names) == 1 else f'{", ".join(names[:-1])} and {names[-1]}'


def propose(session, *, current_user, floor_plan_id, payload):
    run = _authorized_run(session, current_user=current_user, floor_plan_id=floor_plan_id, write=False)
    if payload.candidate_run_id != run.candidate_run_id:
        raise PlanInterpretationError('STALE_INTERPRETATION_RUN')
    active = placement_rule_service.current(session)
    if not active or not active['rules']:
        raise PlanInterpretationError('NO_PLACEMENT_RULES')
    if not _live(payload.rooms) or not _live(payload.walls):
        raise PlanInterpretationError('PLACEMENT_NEEDS_ROOMS')
    from app.services.plan_material_setup import plan_layout
    layout, scale = plan_layout(session, floor_plan_id), _routing_context(session, run)['pixels_per_meter']
    legends = {legend.id: legend for legend in session.scalars(select(SymbolLegend))}
    plane = _candidate(run).payload.source_plane
    plan = _Plan(payload, scale, (plane.width_pixels, plane.height_pixels),
                 {identity: legend.name.strip().casefold() for identity, legend in legends.items()})
    proposed, results = [], []
    for rule in active['rules']:
        legend_id = rule['parameters']['symbol_legend_id']
        rooms, points = rule_rooms(rule, plan.rooms), []
        problem = device_problem(legends.get(legend_id), layout)
        if problem:
            notes = [problem]
        elif not rooms:
            words = ' or '.join(f'“{word}”' for word in rule['parameters']['rooms'])
            notes = [f'No room on this plan has {words} in its name.']
        elif rule['kind'] != 'per_room' and not scale:
            notes = ['The plan has no scale yet. Set it, then ask again.']
        else:
            points, notes = _rule_points(plan, rule, rooms)
        room = min(MOST - len(proposed), 10_000 - payload.first_number - len(proposed))
        if len(points) > room:
            points, notes = points[:max(room, 0)], [*notes, f'Only the first {MOST} suggestions are shown.']
        reference, first = rule_reference(active['version'], rule), payload.first_number + len(proposed)
        proposed.extend({
            'id': f'manual-symbol-{first + at:04d}', 'disposition': 'unresolved',
            'center': {'x': round(x, 4), 'y': round(y, 4)}, 'symbol_legend_id': legend_id, 'rule': reference,
        } for at, (x, y) in enumerate(points))
        results.append({'rule': reference, 'count': len(points), 'notes': notes})
    return {'version': active['version'], 'proposed_symbols': proposed, 'rules': results}


def hints(session, *, current_user, floor_plan_id, payload):
    """The active rules about one kind of device in a room of that name. They are words to read: nothing is checked."""
    _authorized_run(session, current_user=current_user, floor_plan_id=floor_plan_id, write=False)
    active = placement_rule_service.current(session)
    if not active or not active['rules']:
        return []
    names = {identity: name.strip().casefold() for identity, name in session.execute(select(SymbolLegend.id, SymbolLegend.name))}
    name = names.get(payload.symbol_legend_id)
    room = [SimpleNamespace(name=payload.room_name)]
    return [rule_reference(active['version'], rule) for rule in active['rules']
            if name and names.get(rule['parameters']['symbol_legend_id']) == name and rule_rooms(rule, room)]


def checked(session, proposals):
    """The proposals of a draft as they are saved. The words of a rule come from its own version, never from the browser."""
    versions, result = {}, []
    for proposal in proposals:
        number = proposal.rule.version
        if number not in versions:
            row = session.scalar(select(PlacementRuleSet).where(PlacementRuleSet.version == number))
            versions[number] = {rule['id']: rule for rule in row.rules} if row else {}
        rule = versions[number].get(proposal.rule.id)
        if rule is None or rule['parameters']['symbol_legend_id'] != proposal.symbol_legend_id:
            raise PlanInterpretationError('UNKNOWN_PLACEMENT_RULE')
        result.append({**proposal.model_dump(mode='json'), 'rule': rule_reference(number, rule)})
    return result

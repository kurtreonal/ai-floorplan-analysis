"""What a placement rule can say (ticket T6.1), checked before a rule set is saved.

A rule is one of four kinds. Every number in it is typed by an Admin: nothing here is a
default, a recommendation or an electrical-code value. The limits only catch typing mistakes.
"""
from typing import Annotated, Literal

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, StrictFloat, StrictInt, ValidationError
from sqlalchemy import select

from app.models import SymbolLegend
from app.services.pdf_legend_catalog import is_wiring_legend

Word = Annotated[str, Field(min_length=1, max_length=60)]
Number = StrictInt | StrictFloat


class _Parameters(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True, allow_inf_nan=False)
    symbol_legend_id: StrictInt = Field(gt=0)
    # Words to look for in a room's name. Empty means every room.
    rooms: list[Word] = Field(default_factory=list, max_length=20)


class PerRoom(_Parameters):
    """A number of devices in each room."""
    count: StrictInt = Field(ge=1, le=50)
    place: Literal['ceiling', 'walls']


class PerArea(_Parameters):
    """One device for every so many square meters of a room, rounded up."""
    square_meters: Number = Field(ge=0.5, le=10000)
    place: Literal['ceiling', 'walls']


class WallSpacing(_Parameters):
    """Devices along the walls of a room, no farther apart than this."""
    meters: Number = Field(ge=0.1, le=100)


class BesideDoor(_Parameters):
    """One device beside each door of a room, this far from the opening."""
    meters: Number = Field(ge=0, le=10)


KINDS = {'per_room': PerRoom, 'per_area': PerArea, 'wall_spacing': WallSpacing, 'beside_door': BesideDoor}

WRONG = {
    'symbol_legend_id': 'Choose a device from the symbol legends.',
    'rooms': 'Write each room name in 60 letters or less, and 20 names at most.',
    'count': 'Enter a whole number of devices from 1 to 50.',
    'place': 'Choose the ceiling or the walls.',
    'square_meters': 'Enter the square meters, from 0.5 to 10000.',
    ('wall_spacing', 'meters'): 'Enter the distance between devices in meters, from 0.1 to 100.',
    ('beside_door', 'meters'): 'Enter the distance from the door in meters, from 0 to 10.',
}


def _refuse(rule, field, message):
    raise HTTPException(422, {'error': {
        'code': 'INVALID_PLACEMENT_RULE', 'message': f'“{rule.description}”: {message}',
        'details': {'rule_id': rule.id, 'field': field, 'message': message}}})


def check_rules(db, rules, saved=()):
    """The rules as they are stored. Refuses the first one that no plan could follow.

    `saved` are the active rules. One that did not change is kept even when its device was
    turned off since, so that it never blocks a change to another rule.
    """
    result = []
    for rule in rules:
        try:
            parameters = KINDS[rule.kind].model_validate(rule.parameters)
        except ValidationError as error:
            field = str(next(iter(error.errors()[0]['loc']), ''))
            _refuse(rule, field, WRONG.get((rule.kind, field)) or WRONG.get(field)
                    or f'“{field}” does not belong to this kind of rule.')
        result.append(rule.model_dump() | {'parameters': parameters.model_dump()})
    unchanged = [row for row in result if row in list(saved)]
    asked = {row['parameters']['symbol_legend_id'] for row in result if row not in unchanged}
    legends = db.execute(select(SymbolLegend.id, SymbolLegend.name).where(
        SymbolLegend.id.in_(asked), SymbolLegend.is_active.is_(True))).all() if asked else []
    active = {identity for identity, name in legends if not is_wiring_legend(name)}  # A line pattern is not a device.
    for rule, row in zip(rules, result):
        if row not in unchanged and row['parameters']['symbol_legend_id'] not in active:
            _refuse(rule, 'symbol_legend_id', WRONG['symbol_legend_id'])
    return result

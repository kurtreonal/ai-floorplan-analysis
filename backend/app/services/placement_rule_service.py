"""Placement rule sets (tickets T1.4 and T6.1): Admin-managed, versioned, never edited in place.

Rules start from Philippine Electrical Code minimums, labelled `reference` until VED
confirms them (owner decision Q1). Nothing is seeded here: an Admin enters each rule with
its source. `placement_rule_kinds.py` says what a rule can hold; T6.2 turns rules into proposals.
"""
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import func, select
from typing import Any, Literal

from app.models import User
from app.models.placement_rule_set import PlacementRuleSet
from app.services.placement_rule_kinds import check_rules


class PlacementRule(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    id: str = Field(pattern=r'^[a-z0-9][a-z0-9_-]{0,63}$')
    description: str = Field(min_length=1, max_length=500)
    source: str = Field(min_length=1, max_length=200)  # e.g. a PEC article, or "VED"
    status: Literal['reference', 'confirmed']          # reference until VED confirms it
    kind: Literal['per_room', 'per_area', 'wall_spacing', 'beside_door']
    parameters: dict[str, Any] = Field(max_length=20)  # checked by its kind when saving


class RuleSetWrite(BaseModel):
    model_config = ConfigDict(extra='forbid')
    expected_version: int = Field(ge=0, strict=True)  # the version this edit started from
    rules: list[PlacementRule] = Field(max_length=500)

    @field_validator('rules')
    @classmethod
    def unique_ids(cls, rules):
        if len({rule.id for rule in rules}) != len(rules):
            raise ValueError('Each placement rule needs a unique id.')
        return rules


def _summary(row, name=None):
    return {'version': row.version, 'rules': row.rules, 'created_by_user_id': row.created_by_user_id,
            'created_by_name': name, 'created_at': row.created_at, 'active': bool(row.active_marker)}


def _query():
    return select(PlacementRuleSet, User.display_name).join(User, User.id == PlacementRuleSet.created_by_user_id)


def current(db):
    row = db.execute(_query().where(PlacementRuleSet.active_marker.is_(True))).first()
    return _summary(*row) if row else None


def version(db, number):
    """One version with its rules, as it was saved."""
    row = db.execute(_query().where(PlacementRuleSet.version == number)).first()
    if row is None:
        raise HTTPException(404, 'This version of the placement rules does not exist.')
    return _summary(*row)


def overview(db):
    versions = db.execute(_query().order_by(PlacementRuleSet.version.desc()).limit(50)).all()
    return {'current': current(db), 'versions': [_summary(row, name) | {'rules': None, 'rule_count': len(row.rules)} for row, name in versions]}


def save_version(db, admin, data):
    """Store the rules as a new active version; a stale expected_version is refused (409)."""
    latest = db.scalar(select(func.max(PlacementRuleSet.version)).with_for_update()) or 0
    if data.expected_version != latest:
        raise HTTPException(409, 'Placement rules changed since you opened them. Reload and try again.')
    active = current(db)
    rules = check_rules(db, data.rules, active['rules'] if active else ())
    db.query(PlacementRuleSet).filter(PlacementRuleSet.active_marker.is_(True)).update({'active_marker': None})
    db.flush()
    row = PlacementRuleSet(version=latest + 1, rules=rules, created_by_user_id=admin.id, active_marker=True)
    db.add(row)
    from app.services.activity_log import record
    record(db, admin, 'PLACEMENT_RULES_SAVED', 'placement_rules', latest + 1,
           f'Saved placement rules version {latest + 1} ({len(rules)} {"rule" if len(rules) == 1 else "rules"}).')
    db.commit()
    return current(db)

"""Placement rule sets (ticket T1.4): Admin-managed, versioned, never edited in place.

Rules start from Philippine Electrical Code minimums, labelled `reference` until VED
confirms them (owner decision Q1). Nothing is seeded here: an Admin enters each rule with
its source. T6.1 builds the full editor; T6.2 turns rules into proposals.
"""
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import func, select
from typing import Literal

from app.models.placement_rule_set import PlacementRuleSet

Scalar = int | float | str | bool


class PlacementRule(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    id: str = Field(pattern=r'^[a-z0-9][a-z0-9_-]{0,63}$')
    description: str = Field(min_length=1, max_length=500)
    source: str = Field(min_length=1, max_length=200)  # e.g. a PEC article, or "VED"
    status: Literal['reference', 'confirmed']          # reference until VED confirms it
    parameters: dict[str, Scalar] = Field(default_factory=dict, max_length=20)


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


def _summary(row):
    return {'version': row.version, 'rules': row.rules, 'created_by_user_id': row.created_by_user_id,
            'created_at': row.created_at, 'active': bool(row.active_marker)}


def current(db):
    row = db.scalar(select(PlacementRuleSet).where(PlacementRuleSet.active_marker.is_(True)))
    return _summary(row) if row else None


def overview(db):
    versions = db.scalars(select(PlacementRuleSet).order_by(PlacementRuleSet.version.desc()).limit(50)).all()
    return {'current': current(db), 'versions': [_summary(row) | {'rules': None, 'rule_count': len(row.rules)} for row in versions]}


def save_version(db, admin, data):
    """Store the rules as a new active version; a stale expected_version is refused (409)."""
    latest = db.scalar(select(func.max(PlacementRuleSet.version)).with_for_update()) or 0
    if data.expected_version != latest:
        raise HTTPException(409, 'Placement rules changed since you opened them. Reload and try again.')
    db.query(PlacementRuleSet).filter(PlacementRuleSet.active_marker.is_(True)).update({'active_marker': None})
    db.flush()
    row = PlacementRuleSet(version=latest + 1, rules=[rule.model_dump() for rule in data.rules],
                           created_by_user_id=admin.id, active_marker=True)
    db.add(row)
    from app.services.activity_log import record
    record(db, admin, 'PLACEMENT_RULES_SAVED', 'placement_rules', latest + 1,
           f'Saved placement rules version {latest + 1} ({len(data.rules)} rules).')
    db.commit()
    return current(db)

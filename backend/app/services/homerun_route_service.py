"""The suggested ways from homerun marks to their panels, for the plan on screen (R2).

It takes the same steps as saving the plan, so that saving gives the same ways. It writes nothing.
"""
import re

from sqlalchemy import select

from app.models import FloorPlan, SymbolLegend
from app.routing.draft_wiring import generate_draft_wiring
from app.routing.endpoint_connections import connect_touching_endpoints
from app.services.interpretation_records import PlanInterpretationError, _authorized_run, _candidate
from app.services.wiring_legend_service import annotate_wiring


def suggest(session, *, current_user, floor_plan_id, payload):
    run = _authorized_run(session, current_user=current_user, floor_plan_id=floor_plan_id, write=False)
    if payload.candidate_run_id != run.candidate_run_id:
        raise PlanInterpretationError('STALE_INTERPRETATION_RUN')
    candidate, sent = _candidate(run), payload.model_dump(mode='json')
    names = dict(session.execute(select(SymbolLegend.id, SymbolLegend.name).where(SymbolLegend.is_active.is_(True))).all())
    plan = {**sent, 'symbols': [{**symbol, 'class_name': names.get(symbol['symbol_legend_id'])} for symbol in sent['symbols']]}
    title = session.get(FloorPlan, run.floor_plan_id).original_filename
    plan = connect_touching_endpoints(candidate, annotate_wiring(session, candidate, plan, drawing_name=title))
    generated, notes = generate_draft_wiring(candidate, plan)
    plan = annotate_wiring(session, candidate, {**plan, 'generated_wiring': generated}, drawing_name=title)
    plan = connect_touching_endpoints(candidate, plan)

    found = {symbol.id: symbol.observed_label or (symbol.training_legend.name if symbol.training_legend else '')
             for symbol in candidate.payload.symbols.items}
    marks = {symbol['id'] for symbol in plan['symbols'] if symbol['disposition'] != 'rejected'
             and re.search(r'home.?run', symbol['class_name'] or found.get(symbol['id']) or '', re.I)}
    joins = {wire['id']: wire.get('junction_attachments') or [] for wire in sent['observed_wiring']}
    kept = {wire['id'] for wire in plan['generated_wiring']}
    return {
        'routes': [wire for wire in plan['generated_wiring'] if wire.get('algorithm') == 'astar' and wire['source_device_id'] in marks
                   and wire['disposition'] == 'unresolved' and wire.get('assignment_state') == 'unresolved' and not wire.get('suppression_reason')],
        'dropped': [wire['id'] for wire in sent['generated_wiring'] if wire['id'] not in kept],
        'joined': [{'wire_id': wire['id'], 'junction_attachments': wire['junction_attachments']} for wire in plan['observed_wiring']
                   if wire.get('junction_attachments') and wire['id'] in joins and wire['junction_attachments'] != joins[wire['id']]],
        # Only what is said about a homerun: the rest of a plan's notes do not change here.
        'notes': [note for note in notes if note.split(':')[0] in marks],
    }

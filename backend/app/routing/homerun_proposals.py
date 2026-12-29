"""Bounded A* proposals for power homeruns with an unambiguous in-view panel.

`homerun_paths.py` says which way is the best one.
These are generated alternatives, not detected copper, circuit assignments or
billable observed spans. Existing edited paths and removal tombstones win.
"""
import re
from time import monotonic
from app.routing.graph import RoutingError
from app.routing.homerun_paths import HomerunPaths


def _ways(ready, bands, rooms, existing, protected, deadline):
    """The points and wall crossings of every homerun, or None for a point outside its plan.

    Homeruns to one panel are routed together, the nearest first, so that the farther ones
    can follow a path that is already there. Whether they lie in the ceiling or under the
    floor makes no difference here: often that is only known after this step.
    Marks that are missing from the answer did not fit in the time.
    """
    groups={}
    for item in ready:
        groups.setdefault((item['panel_id'],item['bounds']),[]).append(item)
    ways={}
    for (panel_id,bounds),items in groups.items():
        if monotonic()>deadline: break
        kept=[[(p['x'],p['y']) for p in w['points']] for w in existing if w.get('source_device_id') in protected
            and (w['points'][-1]==dict(x=items[0]['end'][0],y=items[0]['end'][1]) if w.get('target_kind')=='other_floor' else w.get('target_id')==panel_id) and w.get('disposition')!='rejected' and not w.get('suppression_reason')][:32]
        paths=HomerunPaths(items[0]['end'],bounds,bands,rooms=rooms,marks=[i['start'] for i in items],shared=kept,reach=(12,40))
        far=lambda i:abs(i['start'][0]-i['end'][0])+abs(i['start'][1]-i['end'][1])
        for item in sorted(items,key=lambda i:(far(i),i['identity'])):
            if monotonic()>deadline: break
            try: ways[item['identity']]=paths.find(item['start'])
            except RoutingError: ways[item['identity']]=(None,0)
    return ways


def _shortest(undecided, bands, rooms, deadline):
    """The panel with the shortest way, for every homerun on a plan with several panels.

    It is only a guess: a designer confirms it. None means that no panel can be reached, and
    a homerun that is missing from the answer did not fit in the time.
    """
    paths,guesses={},{}
    for item in undecided:
        (x,y),best=item['start'],None
        for direct,panel_id,end in sorted((abs(x-c['x'])+abs(y-c['y']),identity,(c['x'],c['y'])) for identity,_,c in item['options']):
            if best and direct>=best[0]: break  # No way is shorter than the direct one.
            if monotonic()>deadline: return guesses
            key=(panel_id,item['bounds'])
            if key not in paths:
                paths[key]=HomerunPaths(end,item['bounds'],bands,rooms=rooms,reach=(12,40),
                    marks=[i['start'] for i in undecided if i['bounds']==item['bounds']])
            try: way,_=paths[key].find(item['start'])
            except RoutingError: continue
            length=sum(abs(a[0]-b[0])+abs(a[1]-b[1]) for a,b in zip(way,way[1:]))
            if best is None or length<best[0]: best=(length,panel_id,end)
        guesses[item['identity']]=best
    return guesses


def propose(candidate, review, existing, *, budget_seconds=1):
    payload = candidate.payload
    saved = {s['id']:s for s in (review or {}).get('symbols',[])}
    predictions = {s.id:s for s in payload.symbols.items}
    symbols = []
    for identity in saved if review and 'symbols' in review else predictions:
        s, p = saved.get(identity,{}), predictions.get(identity)
        if s.get('disposition')=='rejected': continue
        name = s.get('class_name') or (p.observed_label or (p.training_legend.name if p.training_legend else '') if p else '')
        center = s.get('center') or (p.center.model_dump() if p else None)
        if center: symbols.append((identity,name,center))
    panels = [s for s in symbols if re.search(r'\bpanel\s*board\b',s[1],re.I) and not re.search(r'home.?run|fire|alarm|security|data|cctv',s[1],re.I)]
    called = {identity:f"{name} {saved.get(identity,{}).get('panel_name') or ''}" for identity,name,_ in panels}
    homes = [s for s in symbols if re.search(r'home.?run',s[1],re.I) and not re.search(r'cctv|security|datacom|telephone|monitor',s[1],re.I)]
    walls = (review or {}).get('walls',[w.model_dump() for w in payload.walls.items])
    walls = [w for w in walls if w.get('disposition')!='rejected']
    bands=[((w['start']['x'],w['start']['y']),(w['end']['x'],w['end']['y']),max(2,float(w.get('estimated_thickness_pixels') or 6)/2)) for w in walls]
    rooms = (review or {}).get('rooms',[r.model_dump() for r in payload.rooms.items])
    rooms = [[(p['x'],p['y']) for p in r['boundary']] for r in rooms if r.get('disposition')!='rejected']
    result,notes = list(existing),[]
    observed=(review or {}).get('observed_wiring', [])
    # The drawn arrows that leave each homerun mark. A proposal can start at the tip of one.
    leaders={}
    for contact in payload.observed_routes.connections:
        if contact.route_node_id and contact.ambiguity=='unambiguous':
            leaders.setdefault(contact.to_ref,set()).add(contact.from_ref)
    def joins_its_leader(wire,join):
        members=[w for w in [*observed,*existing] if w is not wire
            and any(a['junction_id']==join['junction_id'] for a in w.get('junction_attachments') or [])]
        return join['point_index']==0 and bool(members) and all(
            f"segment:{w['id']}" in leaders.get(f"symbol:{wire.get('source_device_id')}",()) and w.get('disposition','unresolved')=='unresolved'
            and not w.get('suppression_reason') and not w.get('auto_connect_disabled_endpoints') for w in members)
    def pristine(wire):
        # The start on the homerun mark, or on its arrow, is this module's own, not a
        # designer's connection. A saved but untouched proposal can still be refreshed.
        own=all(a.get('point_index')==0 and a.get('symbol_id')==wire.get('source_device_id')
            and a.get('terminal_id')=='design-anchor' for a in wire.get('device_attachments') or [])
        return (wire.get('algorithm')=='astar' and wire.get('disposition')=='unresolved' and own
            and not wire.get('auto_connect_disabled_endpoints')
            and all(joins_its_leader(wire,a) for a in wire.get('junction_attachments') or []) and not wire.get('suppression_reason'))
    protected={w.get('source_device_id') for w in existing if not pristine(w)}
    replaceable={w.get('source_device_id'):i for i,w in enumerate(existing)
        if pristine(w) and w.get('source_device_id') not in protected}
    counter=max((int(w['id'].rsplit('-',1)[-1]) for w in existing if re.fullmatch(r'manual-route-\d+',w['id'])),default=0)
    deadline=monotonic()+budget_seconds
    ready=[]
    # Untouched proposals of this module whose mark or panel is gone. They would point at
    # nothing. Other saved suggestions, such as a wire from a device to a trace, are not ours.
    def ours(wire):
        source=saved.get(wire.get('source_device_id'),{})
        return wire.get('target_kind') in ('device','other_floor') and wire.get('assignment_state')=='unresolved' and (
            bool(re.search(r'home.?run',source.get('class_name') or '',re.I))
            or any(a.get('terminal_id')=='design-anchor' for a in wire.get('device_attachments') or []))
    gone=set(replaceable)-{identity for identity,_,_ in homes}
    for identity,name,point in homes:
        if identity in protected: continue
        # Every homerun counts, so one that is left out is named, never dropped silently.
        if monotonic()>deadline:
            notes.append(f'{identity}: there was no time left to route this homerun.');continue
        region=next((r.bounds for r in payload.regions if r.kind=='plan_region' and r.bounds.x<=point['x']<=r.bounds.x+r.bounds.width and r.bounds.y<=point['y']<=r.bounds.y+r.bounds.height),None)
        choices=[p for p in panels if region and region.x<=p[2]['x']<=region.x+region.width and region.y<=p[2]['y']<=region.y+region.height]
        # Only a designer chooses a panel on another floor. On this plan the way ends where the wires go through.
        passage=(saved.get(identity,{}).get('homerun_other_floor') or {}).get('center')
        if passage:
            if not (region and region.x<=passage['x']<=region.x+region.width and region.y<=passage['y']<=region.y+region.height):
                gone.add(identity)
                notes.append(f'{identity}: the place where the wires go through is not on the drawing of this homerun.');continue
            choices=[(f"through {passage['x']} {passage['y']}",'',passage)]
        if not choices:
            gone.add(identity)
            notes.append(f'{identity}: select a plan containing one compatible power panel before proposing its homerun.');continue
        # A written panel reference must match the actual panel label, not proximity.
        reference=re.search(r'\b(?:to|panel)\s*[:#-]?\s*([A-Z]{1,4}[-\d]*)\b',name)
        reference=reference[1] if reference and reference[1] not in ('HOMERUN','TO') else None
        written=[p for p in choices if reference and re.search(r'(?<!\w)'+re.escape(reference)+r'(?!\w)',called[p[0]],re.I)]
        # With several panels, only a designer's choice decides. Until then the panel is marked as a guess.
        chosen=[p for p in choices if passage or p[0]==saved.get(identity,{}).get('homerun_panel_id')]
        guessed=len(choices)>1 and not chosen
        if reference and not written and not chosen:
            gone.add(identity)
            notes.append(f'{identity}: written panel identity is not resolved; no panel was guessed.');continue
        options=chosen or written or choices
        # Prefer the existing explicit homerun contact, not its glyph centre.
        # This aligns a generated continuation without claiming newly observed
        # copper or merging circuits merely because lines are nearby.
        contacts=[(wire,wire['points'][a['point_index']]) for wire in observed
            if wire.get('disposition')!='rejected' and not wire.get('suppression_reason')
            for a in wire.get('device_attachments', []) if a['symbol_id']==identity
            and a['point_index'] in (0,len(wire['points'])-1)]
        # A source homerun leader ends at the arrow, not at the circuit label's
        # centre. Bind its exact source endpoint to the generated continuation.
        source_contacts=[]
        for contact in payload.observed_routes.connections:
            if contact.to_ref!=f'symbol:{identity}' or not contact.route_node_id or contact.ambiguity!='unambiguous':continue
            wire=next((w for w in observed if f"segment:{w['id']}"==contact.from_ref and w.get('disposition','unresolved')=='unresolved' and not w.get('suppression_reason') and not w.get('auto_connect_disabled_endpoints')),None)
            if not wire:continue
            matches=[i for i in (0,len(wire['points'])-1) if wire['points'][i]==contact.path_anchor.model_dump()]
            if len(matches)==1:source_contacts.append((wire,matches[0]))
        contacts.extend((wire,wire['points'][index]) for wire,index in source_contacts)
        anchors={(p['x'],p['y']) for _,p in contacts}
        if len(anchors)>1:
            notes.append(f'{identity}: choose the intended homerun terminal before routing.');continue
        start=next(iter(anchors)) if anchors else (point['x'],point['y'])
        metadata={}
        for key in ('installation_method','line_style','wiring_legend_id','wiring_legend_name','circuit_id','height_above_floor_meters','elevation_meters'):
            values={w.get(key) for w,_ in contacts if w.get(key) is not None and w.get(key)!='unknown'}
            if len(values)==1: metadata[key]=next(iter(values))
        panel_id,_,goal=options[0]
        ready.append(dict(identity=identity,panel_id=panel_id,start=start,end=(goal['x'],goal['y']),options=options,guessed=guessed,
            bounds=(region.x,region.y,region.x+region.width,region.y+region.height),
            passage=bool(passage),contacts=contacts,source_contacts=source_contacts,metadata=metadata,at_mark=start==(point['x'],point['y'])))
    undecided=[item for item in ready if len(item['options'])>1]
    guesses=_shortest(undecided,bands,rooms,deadline)
    for item in undecided:
        identity,best=item['identity'],guesses.get(item['identity'])
        if best: item['panel_id'],item['end']=best[1:]
        elif identity in guesses:
            gone.add(identity)
            notes.append(f'{identity}: no permitted orthogonal route to the panel.')
        else: notes.append(f'{identity}: there was no time left to route this homerun.')
    ready=[item for item in ready if len(item['options'])==1 or guesses.get(item['identity'])]
    ways=_ways(ready,bands,rooms,existing,protected,deadline)
    for item in ready:
        identity,panel_id,metadata=item['identity'],item['panel_id'],item['metadata']
        contacts,source_contacts=item['contacts'],item['source_contacts']
        way=ways.get(identity)
        if way is None:
            notes.append(f'{identity}: there was no time left to route this homerun.');continue
        points,crossed=way
        if points is None:
            gone.add(identity)
            notes.append(f'{identity}: no permitted orthogonal route to the panel.');continue
        if crossed: notes.append(f'{identity}: this homerun crosses {crossed} wall(s), above the ceiling or under the floor.')
        counter+=1
        if counter>9999 or len(result)>=2048: break
        replacement=replaceable.get(identity)
        proposal=dict(id=existing[replacement]['id'] if replacement is not None else f'manual-route-{counter:04d}',disposition='unresolved',points=[dict(x=x,y=y) for x,y in points],
            completeness='partial',elevation_meters=None,installation_method='unknown',line_style='unknown',
            algorithm='astar',source_device_id=identity,target_id=identity if item['passage'] else panel_id,target_kind='other_floor' if item['passage'] else 'device',assignment_state='unresolved')
        proposal.update(metadata)
        if item['guessed']: proposal['panel_guess']=True
        if source_contacts:
            used={a['junction_id'] for w in observed+result for a in w.get('junction_attachments',[])}
            junction=next((a['junction_id'] for wire,index in source_contacts for a in wire.get('junction_attachments',[]) if a['point_index']==index),None)
            if junction is None:junction=next((f'junction-{n:04d}' for n in range(1,10000) if f'junction-{n:04d}' not in used),None)
            if junction is None:continue
            proposal['junction_attachments']=[dict(junction_id=junction,point_index=0)]
            for wire,index in source_contacts:
                if not any(a['point_index']==index for a in wire.get('junction_attachments',[])):
                    wire['junction_attachments']=[*wire.get('junction_attachments',[]),dict(junction_id=junction,point_index=index)]
        elif not contacts and item['at_mark']:
            proposal['device_attachments']=[dict(symbol_id=identity,point_index=0,terminal_id='design-anchor')]
        if replacement is not None: result[replacement]=proposal
        else: result.append(proposal)
    stale={replaceable[identity] for identity in gone if identity in replaceable and ours(existing[replaceable[identity]])}
    if len(result)>len(existing): notes.append('Homerun A* proposals stay inside the building where they can, then take the shortest orthogonal path. Review circuit, terminals and service level; proposals remain separate from observed quantities.')
    return [w for i,w in enumerate(result) if i not in stale],notes

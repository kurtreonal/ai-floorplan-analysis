"""Append missing exact-SKU quote prices, preserving every existing VED price.

Use --apply to commit. Default is a read-only reconciliation. Does not overwrite
priced components, rename products, mark partial recipes complete, or touch
historical estimates. Uses existing pricing/assembly services and audit logs.
"""
import argparse,json
from copy import deepcopy
from datetime import datetime,timezone
from pathlib import Path
from sqlalchemy import select
from app.core.database import get_session_factory
from app.models import Material,MaterialAssembly,MaterialPrice,User
from app.schemas.material_price import MaterialPriceWrite
from app.schemas.material_assembly import AssemblyWrite
from app.services.material_price_service import update_material_price
from app.services.material_assembly_service import save as save_assembly

ROOT=Path(__file__).resolve().parents[1]
manifest=json.loads((ROOT/'docs/catalog/device-brand-quotes-2026-11-03.json').read_text())
parser=argparse.ArgumentParser();parser.add_argument('--apply',action='store_true');args=parser.parse_args()
with get_session_factory()() as db:
    user=db.scalar(select(User).where(User.email=='kurtpascua026@gmail.com'))
    if not user or user.role.name!='ADMIN':raise ValueError('The retained VED Admin account is required.')
    materials={m.code:m for m in db.scalars(select(Material))}
    records=list(db.scalars(select(MaterialAssembly).order_by(MaterialAssembly.material_id).with_for_update() if args.apply else select(MaterialAssembly)))
    priced_ids=set(db.scalars(select(MaterialPrice.material_id).distinct()))
    protected_prices=[(p.id,p.material_id,p.version_number,str(p.unit_price),p.currency,p.unit,p.effective_at) for p in db.scalars(select(MaterialPrice))]
    protected_recipes={r.material_id:(r.revision,deepcopy(r.document),deepcopy(r.price_snapshot)) for r in records if r.material_id in priced_ids}
    selected=[]
    for quote in manifest['quotes']:
        material=materials.get(quote['component_code'])
        if not material or material.unit!=quote['unit'] or quote['sku'].casefold() not in material.name.casefold():raise ValueError('Exact SKU / unit mismatch: '+quote['component_code'])
        if material.id not in priced_ids:selected.append((material,quote))
    print(json.dumps({'mode':'apply' if args.apply else 'read-only','missing_exact_component_quotes':len(selected),'already_priced_preserved':len(manifest['quotes'])-len(selected),'priced_assemblies_protected':len(protected_recipes)}))
    if args.apply:
        affected={}
        for material,quote in selected:
            source=manifest['sources'][quote['source']]
            update_material_price(db,current_user=user,material_id=material.id,request=MaterialPriceWrite(unit_price=quote['price_php'],currency='PHP',effective_at=datetime.now(timezone.utc)))
            for record in records:
                if any(c['material_id']==material.id for c in record.document['components']):affected.setdefault(record.material_id,[]).append(source)
        for material_id,sources in affected.items():
            record=next(r for r in records if r.material_id==material_id);material=db.get(Material,material_id)
            document=deepcopy(record.document)
            # Idempotent provenance in the existing scope/source fields.
            notes=' '.join(dict.fromkeys(source['basis'] for source in sources))
            document['scope']=(document['scope']+' Reference quote: '+notes)
            document['source_references']=list(dict.fromkeys(document.get('source_references',[])+[s['url'] for s in sources]))
            data=AssemblyWrite(expected_revision=record.revision,code=material.code,name=material.name,brand=record.brand,device_type=record.device_type,is_default=record.is_default,**{key:document[key] for key in ('components','scope','specifications','source_references','assumed','scope_complete')})
            save_assembly(db,user,data,material_id=material_id,commit=False)
        db.flush()
        after={(p.id,p.material_id,p.version_number,str(p.unit_price),p.currency,p.unit,p.effective_at) for p in db.scalars(select(MaterialPrice))}
        if not set(protected_prices).issubset(after):raise ValueError('Existing price history changed; transaction will be rolled back.')
        for material_id,original in protected_recipes.items():
            record=db.get(MaterialAssembly,material_id)
            if (record.revision,record.document,record.price_snapshot)!=original:raise ValueError('A priced VED recipe changed; transaction will be rolled back.')
        db.commit()
        print(json.dumps({'committed_component_quotes':len(selected),'priced_partial_assemblies':len(affected),'existing_VED_prices_and_recipes':'preserved'}))

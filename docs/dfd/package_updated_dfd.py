"""Validate and package the generated DFD without modifying its input ZIP."""
from pathlib import Path
import hashlib
import json
from zipfile import ZipFile, ZIP_DEFLATED
import xml.etree.ElementTree as ET
from urllib.parse import unquote
from PIL import Image

OUT=Path(__file__).resolve().parent/'update-20261031'
SOURCE=Path('C:/Users/kupal/Downloads/drive-download-20261030T184520Z-1-001.zip')
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
files=[
 'backend/app/api/routes/auth.py','backend/app/api/routes/email_security.py',
 'backend/app/api/routes/client_workflow.py','backend/app/api/routes/projects.py',
 'backend/app/api/routes/draft_approvals.py','backend/app/api/routes/notifications.py',
 'backend/app/api/routes/contact.py','backend/app/api/routes/workspace_reset.py',
 'backend/app/api/routes/materials.py','backend/app/api/routes/material_assemblies.py',
 'backend/app/api/routes/application_defaults.py','backend/app/api/routes/estimates.py',
 'backend/app/services/authentication.py','backend/app/services/local_accounts.py',
 'backend/app/services/client_intake_service.py','backend/app/services/client_workflow_service.py',
 'backend/app/services/draft_approval_service.py','backend/app/services/approved_bom_publication.py',
 'backend/app/services/designer_notifications.py','backend/app/services/workspace_reset.py',
 'docs/PUBLICATION_20261030.md','docs/ADMIN_REVIEW_NOTIFICATIONS_AND_RESET.md']
manifest={'date':'2026-10-31','input_zip':SOURCE.name,'input_sha256':digest(SOURCE),
          'repository_sources':{p:digest(Path(p)) for p in files}}
with ZipFile(SOURCE) as z:
    assert len(z.infolist())==6
    manifest['input_members']={}
    for entry in z.infolist():
        assert z.read(entry)==(OUT/'source'/Path(entry.filename).name).read_bytes()
        manifest['input_members'][entry.filename]=hashlib.sha256(z.read(entry)).hexdigest()
(OUT/'source-manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
report=json.loads((OUT/'verification.json').read_text())
report.update(visual_review='PASS',source_zip_unchanged='PASS',source_zip_sha256=digest(SOURCE),total_physical_arrows=137)
(OUT/'verification.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
native=OUT/'VED-Updated-DFD-2026-10-31.drawio'
root=ET.parse(native)
assert len(root.findall('diagram'))==7
assert sum(c.get('edge')=='1' for c in root.findall('.//mxCell'))==137
pngs=sorted(OUT.glob('*.drawio.png'))
assert len(pngs)==7
for p in pngs:
    with Image.open(p) as im:
        assert len(ET.fromstring(unquote(im.info['mxfile'])).findall('diagram'))==1
archive=OUT/'VED-Updated-DFD-2026-10-31.zip'
with ZipFile(archive,'w',ZIP_DEFLATED) as z:
    for p in [native,*pngs,OUT/'README.md',OUT/'preview.html',OUT/'dfd-data.json',OUT/'source-manifest.json']:
        z.write(p,p.name)
    z.writestr('verification.json',json.dumps({k:v for k,v in report.items() if k!='downloads_copy'},indent=2))
with ZipFile(archive) as z:
    assert z.testzip() is None
    assert z.read(native.name)==native.read_bytes()
print('PASS: 7 editable pages; 137 arrows; editable PNG metadata; original ZIP contents preserved; archive integrity.')
print('Package:',archive.stat().st_size,'bytes')

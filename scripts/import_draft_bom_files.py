"""One-time import of approved-draft BOM JSON files into draft_bom_publications.

Before 16 December 2026, each Admin-approved draft BOM was written to
REPORT_DIR/client-bom/publication-<activity id>.json. They now live in the database.
This copies any file not yet imported. The files are left untouched.

Run from the repository root after `python -m app.core.schema` has created the table:

    backend\\.venv\\Scripts\\python.exe scripts\\import_draft_bom_files.py          # dry run
    backend\\.venv\\Scripts\\python.exe scripts\\import_draft_bom_files.py --apply
"""
import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
from sqlalchemy import select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.config import REPOSITORY_ROOT, get_settings  # noqa: E402
from app.core.database import get_engine  # noqa: E402
from app.models.account_security import AdminActivity  # noqa: E402
from app.models.client_workflow import DraftBomPublication  # noqa: E402

ACTION = 'DRAFT_BOM_PUBLISHED'
NAME = re.compile(r'publication-(\d+)\.json\Z')


def source_directory():
    configured = get_settings().report_dir or Path('storage/reports')
    root = configured if configured.is_absolute() else REPOSITORY_ROOT / configured
    return root / 'client-bom'


def plan_imports(session, directory):
    """Yield (activity_id, project_id, document, reason) for every file; reason is None to import."""
    for path in sorted(directory.glob('publication-*.json')):
        match = NAME.fullmatch(path.name)
        if not match:
            continue
        activity_id = int(match.group(1))
        try:
            document = json.loads(path.read_text(encoding='utf-8'))
        except (OSError, ValueError):
            yield activity_id, None, None, 'unreadable'
            continue
        activity = session.get(AdminActivity, activity_id)
        project_id = document.get('project_id') if isinstance(document, dict) else None
        if activity is None or activity.action != ACTION or activity.target_id != project_id:
            yield activity_id, project_id, None, 'no matching publication activity'
        elif session.scalar(select(DraftBomPublication.id).where(DraftBomPublication.admin_activity_id == activity_id)):
            yield activity_id, project_id, None, 'already imported'
        else:
            yield activity_id, project_id, document, None


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--apply', action='store_true', help='write rows; without it, only report')
    args = parser.parse_args(argv)
    directory = source_directory()
    if not directory.is_dir():
        print('No client-bom folder; nothing to import.')
        return 0
    with Session(get_engine()) as session:
        imported = 0
        for activity_id, project_id, document, reason in list(plan_imports(session, directory)):
            if reason:
                print(f'skip publication-{activity_id}: {reason}')
                continue
            print(f'{"import" if args.apply else "would import"} publication-{activity_id} (project {project_id})')
            if args.apply:
                session.add(DraftBomPublication(admin_activity_id=activity_id, project_id=project_id, document=document))
                imported += 1
        if args.apply:
            session.commit()
            print(f'Imported {imported} file(s).')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())

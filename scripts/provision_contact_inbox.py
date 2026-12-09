"""Explicit, additive prototype setup for the contact inbox; no record changes."""
import argparse
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))

from sqlalchemy import create_engine, inspect
from sqlalchemy.engine import make_url
from app.core.config import get_settings
from app.core.database import get_engine
from app.models.contact_message import ContactMessage


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--xampp-config', type=Path)
    args = parser.parse_args()
    if get_settings().app_env.casefold() != 'development':
        raise SystemExit('Contact inbox initialization requires APP_ENV=development.')
    engine = get_engine()
    if args.xampp_config:
        config = args.xampp_config.read_text(encoding='utf-8')
        def setting(key):
            match = re.search(r"\$cfg\['Servers'\]\[\$i\]\['" + key + r"'\]\s*=\s*'([^']*)'", config)
            if match is None:
                raise ValueError('Incomplete local administrator configuration.')
            return match[1]
        url = make_url(get_settings().database_url).set(username=setting('user'), password=setting('password'))
        engine = create_engine(url, connect_args={'connect_timeout': 5})
    try:
        before = set(inspect(engine).get_table_names())
        ContactMessage.__table__.create(engine, checkfirst=True)
        after = set(inspect(engine).get_table_names())
        print({'created_tables': sorted(after - before), 'tables_removed': sorted(before - after), 'existing_records_modified': False})
    except Exception as error:
        print({'status': 'failed', 'error_type': type(error).__name__})
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())

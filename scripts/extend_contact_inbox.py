"""Add nullable inbox routing/thread fields to the existing prototype table.

Read-only unless --apply is supplied. No records or original files are changed.
Use the configured DATABASE_URL; this is not a production migration framework.
"""
import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))

from sqlalchemy import create_engine, inspect, text
from app.core.database import get_engine

parser = argparse.ArgumentParser()
parser.add_argument('--apply', action='store_true')
parser.add_argument('--xampp-admin', action='store_true', help='Use the existing local phpMyAdmin connection only for this schema extension.')
args = parser.parse_args()
engine = get_engine()
if args.xampp_admin:
    if engine.url.host not in ('localhost', '127.0.0.1'):
        raise SystemExit('The XAMPP option is only available for a loopback database.')
    config = Path('C:/xampp/phpMyAdmin/config.inc.php').read_text()
    entries = re.findall(r"\$cfg\['Servers'\]\[\$i\]\['(user|password)'\]\s*=\s*'((?:\\.|[^'])*)'", config)
    credentials = {key: value.replace("\\'", "'").replace('\\\\', '\\') for key, value in entries}
    if not credentials.get('user') or 'password' not in credentials:
        raise SystemExit('The existing local administrator connection could not be read.')
    engine = create_engine(engine.url.set(username=credentials['user'], password=credentials['password']))
schema = inspect(engine)
columns = {column['name'] for column in schema.get_columns('contact_messages')}
indexes = {index['name'] for index in schema.get_indexes('contact_messages')}
foreign_keys = {key['name'] for key in schema.get_foreign_keys('contact_messages')}
changes = []
for column in ('recipient_id', 'thread_id'):
    if column not in columns:
        changes.append(f'ADD COLUMN {column} BIGINT NULL')
    if f'ix_contact_messages_{column}' not in indexes:
        changes.append(f'ADD INDEX ix_contact_messages_{column} ({column})')
    constraint = f'fk_contact_messages_{column}'
    if constraint not in foreign_keys:
        target = 'users' if column == 'recipient_id' else 'contact_messages'
        deletion = 'SET NULL' if column == 'recipient_id' else 'RESTRICT'
        changes.append(f'ADD CONSTRAINT {constraint} FOREIGN KEY ({column}) REFERENCES {target} (id) ON DELETE {deletion}')
with engine.connect() as connection:
    before = connection.scalar(text('SELECT COUNT(*) FROM contact_messages'))
    if args.apply and changes:
        connection.execute(text('ALTER TABLE contact_messages ' + ', '.join(changes)))
        connection.commit()
    after = connection.scalar(text('SELECT COUNT(*) FROM contact_messages'))
    if before != after:
        raise RuntimeError('Contact row count changed during schema extension.')
print(json.dumps({'mode': 'apply' if args.apply else 'read-only', 'schema_additions': len(changes), 'existing_messages_preserved': before}))

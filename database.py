"""The congregation database: one SQLite file, data/congregations.db. Python standard library only."""
import sqlite3
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

DB_PATH = Path(__file__).parent / 'data' / 'congregations.db'
PRESBYTERIES = ['Bremer Brisbane', 'Calvary', 'Central Queensland', 'Mary Burnett', 'Moreton Rivers',
                'North Queensland', 'South Moreton', 'The Downs']
# What a person can type on the page. Everything else is set by the code.
FIELDS = ['name', 'presbytery_id', 'status', 'street', 'suburb', 'state', 'postcode', 'postal_street',
          'postal_suburb', 'postal_state', 'postal_postcode', 'phone', 'email', 'check_note']

SCHEMA = """
CREATE TABLE IF NOT EXISTS presbytery (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  code TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS congregation (
  id INTEGER PRIMARY KEY,
  presbytery_id INTEGER NOT NULL REFERENCES presbytery(id),
  name TEXT NOT NULL CHECK (trim(name) <> ''),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  street TEXT NOT NULL DEFAULT '', suburb TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '', postcode TEXT NOT NULL DEFAULT '',
  postal_street TEXT NOT NULL DEFAULT '', postal_suburb TEXT NOT NULL DEFAULT '',
  postal_state TEXT NOT NULL DEFAULT '', postal_postcode TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
  check_note TEXT NOT NULL DEFAULT '',      -- what a person still needs to check; blank when nothing
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  removed_at TEXT, removed_reason TEXT NOT NULL DEFAULT ''
);
-- Every line of an imported list exactly as it came, including lines that were not used.
CREATE TABLE IF NOT EXISTS import_row (
  id INTEGER PRIMARY KEY,
  imported_at TEXT NOT NULL, source TEXT NOT NULL, line INTEGER NOT NULL,
  raw TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('heading', 'added', 'already listed', 'repeat', 'blank')),
  congregation_id INTEGER REFERENCES congregation(id)
);
"""


class Problem(Exception):
    """Something the person can fix. `code` lets the page react to it."""
    def __init__(self, message, code='invalid'):
        super().__init__(message)
        self.code = code


def now():
    return datetime.now().astimezone().isoformat(timespec='seconds')


@contextmanager
def connect(path=DB_PATH):
    """Open the database, creating it if needed. Saves on success, undoes everything on an error."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=10)
    try:
        db.row_factory = sqlite3.Row
        db.execute('PRAGMA foreign_keys = ON')
        db.executescript(SCHEMA)
        if not db.execute('SELECT 1 FROM presbytery').fetchone():
            db.executemany('INSERT INTO presbytery (name) VALUES (?)', [(p,) for p in PRESBYTERIES])
            db.commit()
        with db:
            yield db
    finally:
        db.close()


def directory(db):
    return {
        'presbyteries': [dict(r) for r in db.execute('SELECT id, name, code FROM presbytery ORDER BY name')],
        'congregations': [dict(r) for r in db.execute(
            'SELECT c.*, p.name AS presbytery FROM congregation c JOIN presbytery p ON p.id = c.presbytery_id '
            'ORDER BY c.name COLLATE NOCASE, c.id')],
    }


def get(db, cid):
    row = db.execute('SELECT * FROM congregation WHERE id = ?', (cid,)).fetchone()
    if not row:
        raise Problem('That congregation is not in the database.', 'missing')
    return row


def clean(db, data):
    out = {f: str(data.get(f) if data.get(f) is not None else '').strip() for f in FIELDS}
    out['status'] = out['status'] or 'open'
    if not out['name']:
        raise Problem('Enter the congregation’s name.')
    if out['status'] not in ('open', 'closed'):
        raise Problem('Status must be open or closed.')
    if not db.execute('SELECT 1 FROM presbytery WHERE id = ?', (out['presbytery_id'],)).fetchone():
        raise Problem('Choose a presbytery.')
    return out


def same_name(db, row, not_id=None):
    return db.execute('SELECT * FROM congregation WHERE presbytery_id = ? AND name = ? COLLATE NOCASE AND id IS NOT ? '
                      'ORDER BY removed_at IS NOT NULL', (row['presbytery_id'], row['name'], not_id)).fetchone()


def refuse_same_name(db, row, allow, not_id=None):
    twin = None if allow else same_name(db, row, not_id)
    if twin and twin['removed_at']:
        raise Problem(f'{twin["name"]} was removed from this presbytery earlier. You can restore it from the Removed list.', 'same_name')
    if twin:
        raise Problem(f'{twin["name"]} is already listed in this presbytery.', 'same_name')


def insert(db, row):
    stamp = now()
    cols = FIELDS + ['created_at', 'updated_at']
    return db.execute(f'INSERT INTO congregation ({", ".join(cols)}) VALUES ({", ".join("?" * len(cols))})',
                      [row[f] for f in FIELDS] + [stamp, stamp]).lastrowid


def add(db, data):
    row = clean(db, data)
    refuse_same_name(db, row, data.get('allow_same_name') is True)
    return insert(db, row)


def update(db, cid, data):
    old = get(db, cid)
    if old['removed_at']:
        raise Problem('Restore this congregation before changing it.')
    row = clean(db, data)
    if (row['name'].lower(), int(row['presbytery_id'])) != (old['name'].lower(), old['presbytery_id']):
        refuse_same_name(db, row, data.get('allow_same_name') is True, cid)
    db.execute(f'UPDATE congregation SET {", ".join(f + " = ?" for f in FIELDS)}, updated_at = ? WHERE id = ?',
               [row[f] for f in FIELDS] + [now(), cid])


def remove(db, cid, confirm_name, reason):
    """Take a congregation off the list. The record is kept, so it can be restored."""
    row = get(db, cid)
    if row['removed_at']:
        raise Problem('This congregation has already been removed.')
    if ' '.join(str(confirm_name or '').split()).lower() != ' '.join(row['name'].split()).lower():
        raise Problem('The name you typed does not match, so nothing was removed.', 'name_mismatch')
    db.execute('UPDATE congregation SET removed_at = ?, removed_reason = ? WHERE id = ?',
               (now(), str(reason or '').strip(), cid))


def restore(db, cid):
    if not get(db, cid)['removed_at']:
        raise Problem('This congregation is already on the list.')
    db.execute("UPDATE congregation SET removed_at = NULL, removed_reason = '', updated_at = ? WHERE id = ?", (now(), cid))

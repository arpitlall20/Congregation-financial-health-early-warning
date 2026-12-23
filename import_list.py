"""Adds a pasted presbytery list to the database.

    python import_list.py data/list.txt
    python import_list.py data/list.txt --repeats "Bremer Brisbane"

The file holds tab-separated rows under a heading for each presbytery. Running it twice adds nothing new.
If the same row sits under two presbyteries, the import stops until --repeats says whose copies to leave out.
Every line is also kept word for word in the import_row table.
"""
import argparse
import re
import sys
from collections import Counter
from pathlib import Path

import database

HEADING = re.compile(r'^(AUUA\d+):?\s+Uniting Church (?:QLD )?Presbytery of (.+)$')
COLS = ['list_status', 'name', 'street', 'suburb', 'state', 'postcode', 'postal_street', 'postal_suburb', 'postal_state',
        'postal_postcode', 'phone', 'email', 'extra1', 'extra2', 'extra3', 'edited']


def phone(text):
    # Spreadsheets drop the leading 0 from Australian numbers typed without spaces.
    return '0' + text if re.fullmatch(r'[23478]\d{8}', text) else text


def notes(r, names, odd_one_out):
    out = []
    if not any(r[c] for c in ('street', 'suburb', 'state', 'postcode')):
        out.append('No location in the list. It may be a grouping of nearby congregations, not a congregation itself.')
    if r['street'].upper() == 'CLOSED' and not r['list_status'].startswith('Closed'):
        out.append(f'The list marks this {r["list_status"]}, but its address says CLOSED.')
    if r['list_status'] in ('Moved', 'To Review'):
        out.append(f'The list marks this “{r["list_status"]}”.')
    if names[r['name'].lower()] > 1:
        out.append('The list has this name twice in this presbytery.')
    extra = [r[c] for c in ('extra1', 'extra2', 'extra3') if r[c]]
    if extra:
        out.append(f'The list has “{", ".join(extra)}” in a column with no heading.')
    if odd_one_out:
        out.append('Check the presbytery: the rows pasted around this one belong to another presbytery.')
    return ' '.join(out)


def run(db, text, source, repeats=None):
    lines, section = [], None
    for n, raw in enumerate(text.lstrip('\ufeff').splitlines(), 1):
        head = HEADING.match(raw.strip())
        if head:
            section = head[2].strip()
            lines.append((n, raw, section, head[1], None))
        elif raw.strip():
            if not section:
                raise database.Problem(f'Line {n} comes before any presbytery heading.')
            cells = [c.strip() for c in raw.split('\t')]
            if len(cells) > len(COLS):
                raise database.Problem(f'Line {n} has {len(cells)} columns. Expected {len(COLS)} at most.')
            lines.append((n, raw, section, None, dict(zip(COLS, cells + [''] * (len(COLS) - len(cells))))))

    where = {}
    for _, raw, sec, _, r in lines:
        if r and r['name']:
            where.setdefault(raw.strip(), set()).add(sec)
    shared = Counter(s for secs in where.values() if len(secs) > 1 for s in secs)
    if shared and repeats not in shared:
        raise database.Problem('The same rows appear under more than one presbytery: '
                               + ', '.join(f'{s} ({n})' for s, n in shared.items())
                               + '. Nothing was imported. Use --repeats to name the presbytery whose copies to leave out.')

    ids, known, stamp, tally = {}, set(), database.now(), Counter()
    for sec in {x[2] for x in lines}:
        code = next(x[3] for x in lines if x[2] == sec and x[3])
        db.execute('INSERT INTO presbytery (name, code) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET code = excluded.code', (sec, code))
        ids[sec] = db.execute('SELECT id FROM presbytery WHERE name = ?', (sec,)).fetchone()[0]
    # Lines added by an earlier import are recognised even if the congregation was edited or removed since.
    for row in db.execute("SELECT raw FROM import_row WHERE outcome = 'added'"):
        known.add(row[0].strip())
    names = {s: Counter(x[4]['name'].lower() for x in lines if x[2] == s and x[4]) for s in ids}
    for n, raw, sec, code, r in lines:
        cid = None
        if code:
            outcome = 'heading'
        elif not r['name']:
            outcome = 'blank'
        elif sec == repeats and len(where[raw.strip()]) > 1:
            outcome = 'repeat'
        elif raw.strip() in known:
            outcome = 'already listed'
        else:
            outcome = 'added'
            row = {f: r.get(f, '') for f in database.FIELDS}
            row.update(presbytery_id=ids[sec], phone=phone(r['phone']),
                       status='closed' if r['list_status'].startswith('Closed') else 'open',
                       check_note=notes(r, names[sec], sec == repeats))
            cid = database.insert(db, row)
        tally[outcome] += 1
        db.execute('INSERT INTO import_row (imported_at, source, line, raw, outcome, congregation_id) VALUES (?, ?, ?, ?, ?, ?)',
                   (stamp, source, n, raw, outcome, cid))
    return tally


def main():
    ap = argparse.ArgumentParser(description='Add a pasted presbytery list to the congregation database.')
    ap.add_argument('file', type=Path)
    ap.add_argument('--repeats', metavar='PRESBYTERY', help='leave out this presbytery’s copies of rows that also appear under another')
    args = ap.parse_args()
    try:
        with database.connect() as db:
            tally = run(db, args.file.read_text(encoding='utf-8-sig'), args.file.name, args.repeats)
    except (database.Problem, OSError, UnicodeDecodeError) as e:
        sys.exit(str(e))
    print(f'Added {tally["added"]}. Already listed: {tally["already listed"]}. '
          f'Repeats left out: {tally["repeat"]}. Blank rows: {tally["blank"]}.')


if __name__ == '__main__':
    main()

"""Tests for the congregation database, the list import and the local server. Every congregation here is made up."""
import json
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path

import database as D
import import_list as I
import server


def line(status, name, street='1 Main St', suburb='Town', extra='', phone='', edited='Last edited'):
    place = [street, suburb, 'QLD', '4000'] if street or suburb else [''] * 4
    return '\t'.join([status, name, *place, 'PO Box 1', 'Town', 'QLD', '4000', phone, 'a@example.org', extra, '', '', edited])


LIST = '\n'.join([
    'AUUA1: Uniting Church Presbytery of Bremer Brisbane' + '\t' * 15,
    line('Reviewed', 'Kettle Bay'), line('Reviewed', 'Fernmere'), line('Reviewed', 'Only Here'),
    'AUUA2 Uniting Church QLD Presbytery of Mary Burnett' + '\t' * 15,
    line('Reviewed', '', '', ''), line('Reviewed', 'Kettle Bay'), line('Reviewed', 'Fernmere'),
    line('Closed (Re-open)', 'Shut', phone='712345678'), line('Reviewed', 'Region', '', ''),
    line('Reviewed', 'Odd', 'CLOSED'), line('Moved', 'Twin', extra='40'), line('Reviewed', 'Twin', '2 Side St')])


class Base(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / 'new' / 'test.db'

    def rows(self):
        with D.connect(self.path) as db:
            return {r['name']: r for r in D.directory(db)['congregations']}

    def pres(self, name='Calvary'):
        with D.connect(self.path) as db:
            return db.execute('SELECT id FROM presbytery WHERE name = ?', (name,)).fetchone()[0]


class Database(Base):
    def test_add_change_remove_restore(self):
        p = self.pres()
        with D.connect(self.path) as db:
            cid = D.add(db, {'name': ' Kettle Bay ', 'presbytery_id': p})
        with D.connect(self.path) as db:
            D.update(db, cid, {'name': 'Kettle Bay', 'presbytery_id': str(p), 'status': 'closed'})
        self.assertEqual(self.rows()['Kettle Bay']['status'], 'closed')
        with D.connect(self.path) as db:
            D.remove(db, cid, 'kettle  bay', 'merged')
        self.assertEqual(self.rows()['Kettle Bay']['removed_reason'], 'merged')
        with D.connect(self.path) as db:
            with self.assertRaises(D.Problem):
                D.remove(db, cid, 'Kettle Bay', '')
            D.restore(db, cid)
        self.assertIsNone(self.rows()['Kettle Bay']['removed_at'])

    def test_remove_needs_the_name(self):
        with D.connect(self.path) as db:
            cid = D.add(db, {'name': 'Kettle Bay', 'presbytery_id': self.pres()})
            for wrong in ('', None, 'Kettle'):
                with self.assertRaises(D.Problem):
                    D.remove(db, cid, wrong, '')
        self.assertIsNone(self.rows()['Kettle Bay']['removed_at'])

    def test_bad_entries_are_refused(self):
        p = self.pres()
        for bad in ({'name': ' ', 'presbytery_id': p}, {'name': 'X', 'presbytery_id': 999}, {'name': 'X', 'presbytery_id': p, 'status': 'gone'}):
            with self.assertRaises(D.Problem), D.connect(self.path) as db:
                D.add(db, bad)
        self.assertEqual(self.rows(), {})

    def test_same_name_needs_a_yes(self):
        with D.connect(self.path) as db:
            one = {'name': 'Bay', 'presbytery_id': self.pres()}
            cid = D.add(db, one)
            D.update(db, cid, {**one, 'phone': '1'})
            with self.assertRaises(D.Problem):
                D.add(db, {**one, 'name': 'BAY'})
            D.add(db, {**one, 'allow_same_name': True})
            D.add(db, {**one, 'presbytery_id': self.pres('The Downs')})


class Import(Base):
    def test_repeats_must_be_settled(self):
        with self.assertRaises(D.Problem), D.connect(self.path) as db:
            I.run(db, LIST, 'list')
        self.assertEqual(self.rows(), {})

    def test_import(self):
        with D.connect(self.path) as db:
            t = I.run(db, LIST, 'list', 'Bremer Brisbane')
            self.assertEqual((t['added'], t['repeat'], t['blank']), (8, 2, 1))
            self.assertEqual([r[0] for r in db.execute('SELECT raw FROM import_row ORDER BY line')], LIST.split('\n'))
            twins = db.execute("SELECT check_note FROM congregation WHERE name = 'Twin'").fetchall()
        r = self.rows()
        self.assertEqual(r['Kettle Bay']['presbytery'], 'Mary Burnett')
        self.assertEqual(r['Kettle Bay']['check_note'], '')
        self.assertIn('Check the presbytery', r['Only Here']['check_note'])
        self.assertEqual((r['Shut']['status'], r['Shut']['phone']), ('closed', '0712345678'))
        self.assertIn('grouping', r['Region']['check_note'])
        self.assertIn('CLOSED', r['Odd']['check_note'])
        self.assertTrue(all('twice' in x[0] for x in twins))
        with D.connect(self.path) as db:
            D.remove(db, r['Shut']['id'], 'Shut', '')
            self.assertEqual(I.run(db, LIST, 'list', 'Bremer Brisbane')['added'], 0)


class Server(Base):
    def setUp(self):
        super().setUp()
        handler = type('TestHandler', (server.Handler,), {'db_path': self.path})
        self.http = server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        self.addCleanup(self.http.server_close)
        self.addCleanup(self.http.shutdown)

    def call(self, path, body=None, **headers):
        req = urllib.request.Request(f'http://127.0.0.1:{self.http.server_port}{path}',
                                     None if body is None else json.dumps(body).encode(),
                                     {'Content-Type': 'application/json', **headers})
        try:
            with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            with e:
                return e.code, e.read()

    def test_round_trip(self):
        p = self.pres()
        status, body = self.call('/api/congregations', {'name': 'Kettle Bay', 'presbytery_id': p})
        self.assertEqual(status, 200)
        cid = json.loads(body)['id']
        self.assertEqual(self.call('/api/congregations', {'name': 'Kettle Bay', 'presbytery_id': p})[0], 409)
        self.assertEqual(self.call(f'/api/congregations/{cid}/remove', {})[0], 400)
        self.assertEqual(self.call(f'/api/congregations/{cid}/remove', {'confirm_name': 'Kettle Bay'})[0], 200)
        self.assertTrue(json.loads(self.call('/api/directory')[1])['congregations'][0]['removed_at'])
        self.assertEqual(self.call('/api/congregations/99/restore', {})[0], 404)

    def test_other_sites_and_files_are_kept_out(self):
        self.assertEqual(self.call('/')[0], 200)
        self.assertEqual(self.call('/api/directory', Host='evil.example')[0], 403)
        self.assertEqual(self.call('/api/congregations', {'name': 'X'}, **{'Content-Type': 'text/plain'})[0], 415)
        self.assertEqual(self.call('/../data/congregations.db')[0], 404)
        self.assertEqual(self.call('/%2e%2e/server.py')[0], 404)


if __name__ == '__main__':
    unittest.main()

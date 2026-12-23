"""Runs the page and its congregation database on this computer only.

    python server.py            then open http://localhost:8000
    python server.py 8080       to use another port
"""
import json
import re
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import database

PAGE = Path(__file__).parent / 'page'
STATUS = {'missing': 404, 'same_name': 409}


class Handler(SimpleHTTPRequestHandler):
    db_path = database.DB_PATH
    # Windows can report the wrong type for these, which stops a browser running the page.
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.html': 'text/html; charset=utf-8',
                      '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml'}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PAGE), **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')  # so a page reload always shows the latest version
        super().end_headers()

    def local(self):
        # Refuses requests that another website sends through the browser under its own name.
        if re.sub(r':\d+$', '', self.headers.get('Host', '')).lower() in ('localhost', '127.0.0.1'):
            return True
        self.reply(403, {'error': 'Open this page as http://localhost.'})
        return False

    def reply(self, status, data):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if not self.local():
            return
        if self.path != '/api/directory':
            return super().do_GET()
        with database.connect(self.db_path) as db:
            self.reply(200, database.directory(db))

    def do_POST(self):
        if not self.local():
            return
        length = int(self.headers.get('Content-Length') or 0)
        raw = self.rfile.read(min(length, 100_000))
        # Another website cannot send this type without asking first, and this server never agrees.
        if self.headers.get('Content-Type', '').split(';')[0].strip() != 'application/json':
            return self.reply(415, {'error': 'Send JSON.'})
        try:
            data = json.loads(raw)
            if not isinstance(data, dict):
                raise ValueError
        except ValueError:
            return self.reply(400, {'error': 'That request could not be read.'})
        found = re.fullmatch(r'/api/congregations(?:/(\d{1,15})/(update|remove|restore))?', self.path)
        if not found:
            return self.reply(404, {'error': 'Not found.'})
        cid, action = int(found[1] or 0), found[2] or 'add'
        try:
            with database.connect(self.db_path) as db:
                if action == 'add':
                    cid = database.add(db, data)
                elif action == 'update':
                    database.update(db, cid, data)
                elif action == 'remove':
                    database.remove(db, cid, data.get('confirm_name'), data.get('reason'))
                else:
                    database.restore(db, cid)
        except database.Problem as e:
            return self.reply(STATUS.get(e.code, 400), {'error': str(e), 'code': e.code})
        self.reply(200, {'id': cid})

    def log_message(self, format, *args):
        pass


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    with database.connect() as db:
        count = db.execute('SELECT count(*) FROM congregation WHERE removed_at IS NULL').fetchone()[0]
    try:
        server = ThreadingHTTPServer(('127.0.0.1', port), Handler)
    except OSError:
        sys.exit(f'Port {port} is in use. Close the other server, or run: python server.py {port + 1}')
    print(f'{count} congregations in {database.DB_PATH}')
    print(f'Open http://localhost:{port} (press Ctrl+C to stop)')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()

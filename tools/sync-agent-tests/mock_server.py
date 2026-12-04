"""Mock stock-sync endpoint for the sync agent test: records each request, answers like the real API."""
import json
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer

OUT = sys.argv[2]
TALLY_REPLY = ('<ENVELOPE><COLLECTION>'
               '<STOCKITEM NAME="Toor Dal Loose"><PARTNO>TD01</PARTNO><CLOSINGBALANCE> 12.500 kgs</CLOSINGBALANCE></STOCKITEM>'
               '<STOCKITEM NAME="Neem Soap"><CLOSINGBALANCE>40 Nos</CLOSINGBALANCE></STOCKITEM>'
               '</COLLECTION></ENVELOPE>')


class H(BaseHTTPRequestHandler):
    def do_POST(self):
        body = self.rfile.read(int(self.headers.get('Content-Length', 0)))
        if self.path == '/' and 'xml' in self.headers.get('Content-Type', ''):
            # Plays Tally's local XML server.
            ok = b'<ID>Stock items</ID>' in body or b'StockItem' in body
            self.send_response(200 if ok else 400)
            self.send_header('Content-Type', 'text/xml; charset=utf-8')
            self.end_headers()
            self.wfile.write(TALLY_REPLY.encode('utf-8'))
            return
        with open(OUT, 'a', encoding='utf-8') as f:
            f.write(json.dumps({'path': self.path, 'key': self.headers.get('X-Sync-Key'), 'body': json.loads(body)}) + '\n')
        if self.headers.get('X-Sync-Key', '').endswith('REVOKED' + 'x' * 36):
            self.send_response(401)
            self.end_headers()
            self.wfile.write(b'{"error":"UNAUTHORIZED"}')
            return
        items = json.loads(body)['items']
        res = {'result': {'summary': {'rows': len(items), 'matched': len(items) - 1, 'changed': 1, 'problems': 1},
                          'problems': [{'code': items[-1]['code'], 'problem': 'NOT_FOUND'}], 'items': []}}
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(json.dumps(res).encode())

    def log_message(self, *a):
        pass


HTTPServer(('127.0.0.1', int(sys.argv[1])), H).serve_forever()

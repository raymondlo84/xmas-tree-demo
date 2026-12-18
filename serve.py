#!/usr/bin/env python3
"""Static file server with no-cache headers.

Why: the demo is ES modules (src/main.js + node_modules/three/...). Plain
`python3 -m http.server` sends no cache headers, so browsers (especially iOS
Safari) can keep serving STALE copies after a fix is pushed — the user then
tests old code and the fix appears not to work. This server sends
Cache-Control: no-store on every response so every load is guaranteed fresh.

Usage:  python3 serve.py [port] [directory]     (defaults: 8471, current dir)
"""
import functools
import http.server
import sys


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, must-revalidate')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8471
    directory = sys.argv[2] if len(sys.argv) > 2 else '.'
    handler = functools.partial(NoCacheHandler, directory=directory)
    with http.server.ThreadingHTTPServer(('0.0.0.0', port), handler) as httpd:
        print(f'serving {directory} on 0.0.0.0:{port} (no-cache)')
        httpd.serve_forever()
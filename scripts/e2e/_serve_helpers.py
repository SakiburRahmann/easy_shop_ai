"""Shared Pages-like static-export server for maintainer verification harnesses.

Next.js static export maps /seller -> seller.html (not seller/index.html),
while nested routes create real directories. Cloudflare Pages resolves
<path>.html first; replicate that ordering exactly.
"""

import http.server
import socketserver
import threading
from contextlib import contextmanager
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / "apps/web/out"


class _Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(OUT), **k)

    def translate_path(self, path):
        path = path.split("?", 1)[0].split("#", 1)[0]
        if path.endswith("/"):
            path = path.rstrip("/") or "/"
        resolved = Path(super().translate_path(path))
        candidates = []
        if path == "/":
            candidates.append(resolved / "index.html")
        else:
            candidates.append(resolved.with_suffix(".html"))
            candidates.append(resolved / "index.html")
            candidates.append(Path(str(resolved) + ".html"))
        candidates.append(resolved)
        for c in candidates:
            if c.exists() and c.is_file():
                return str(c)
        return str(resolved)

    def log_message(self, *a):
        pass


class _Server(socketserver.TCPServer):
    allow_reuse_address = True


@contextmanager
def serve_out(port: int = 4188):
    srv = _Server(("127.0.0.1", port), _Handler)
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    try:
        yield f"http://127.0.0.1:{port}"
    finally:
        srv.shutdown()

#!/usr/bin/env python3
"""Private LAN trial for synthetic receipts using the existing Mac Vision bridge."""
import argparse
import hashlib
import ipaddress
import json
import secrets
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

SITE = Path(__file__).resolve().parent / "site"
BRIDGE = Path.home() / "Downloads/receipt_iphone_mac_bridge"
sys.path.insert(0, str(BRIDGE))
from mac_server import MAX_IMAGE_BYTES, image_suffix
from receipt_local import recognize_apple

CONTENT_SECURITY_POLICY = (
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
    "img-src 'self' blob: data:; connect-src 'self'; frame-src 'self'; "
    "frame-ancestors 'self'; form-action 'none'; object-src 'none'; base-uri 'none'"
)


def recognize(raw, suffix):
    started = time.perf_counter()
    with tempfile.NamedTemporaryFile(suffix=suffix) as image:
        image.write(raw)
        image.flush()
        blocks = recognize_apple(Path(image.name))
    items = [
        {"text": row.text, "score": row.confidence,
         "poly": [[row.x * 1000, row.y * 1000],
                  [(row.x + row.width) * 1000, row.y * 1000],
                  [(row.x + row.width) * 1000, (row.y + row.height) * 1000],
                  [row.x * 1000, (row.y + row.height) * 1000]]}
        for row in blocks
    ]
    return items, round((time.perf_counter() - started) * 1000)


def handler(prefix, host):
    files = {path.relative_to(SITE).as_posix(): path for path in SITE.rglob("*")
             if path.is_file() and path.suffix in {".html", ".js"} and not path.is_symlink()}
    origin = "http://" + host
    recognition_lock = threading.Lock()
    metrics_lock = threading.Lock()
    trials = {}

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            # Don't record client addresses, access URLs, or receipt content.
            pass

        def route(self):
            path = urlsplit(self.path).path
            if self.headers.get("Host") == host and path.startswith(prefix):
                return path.removeprefix(prefix)
            return None

        def respond(self, code, data, mime):
            self.send_response(code)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Security-Policy", CONTENT_SECURITY_POLICY)
            self.end_headers()
            try:
                self.wfile.write(data)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def send_json(self, code, obj):
            self.respond(code, json.dumps(obj, ensure_ascii=False).encode(), "application/json; charset=utf-8")

        def do_GET(self):
            path = self.route()
            if path is None:
                return self.send_json(403, {"error": "Macに表示されたQRから開いてください。"})
            if path == "":
                path = "index.html"
            file = files.get(path)
            if file is None:
                return self.send_json(404, {"error": "ページが見つかりません。"})
            mime = "text/html; charset=utf-8" if file.suffix == ".html" else "application/javascript; charset=utf-8"
            self.respond(200, file.read_bytes(), mime)

        def do_POST(self):
            path = self.route()
            if path not in ("api/scan", "api/timing") or self.headers.get("Origin") != origin:
                return self.send_json(403, {"error": "Macに表示されたQRから開いてください。"})
            if self.headers.get("Transfer-Encoding"):
                return self.send_json(400, {"error": "画像を受信できませんでした。"})
            length = self.headers.get("Content-Length", "")
            limit = MAX_IMAGE_BYTES if path == "api/scan" else 1024
            if not length.isascii() or not length.isdecimal() or len(length) > 9 or not 0 < int(length) <= limit:
                return self.send_json(413, {"error": "画像は14MB以内にしてください。"})
            try:
                self.connection.settimeout(15)
                raw = self.rfile.read(int(length))
            except TimeoutError:
                return self.send_json(408, {"error": "画像の受信に時間がかかりすぎました。"})
            if len(raw) != int(length):
                return self.send_json(400, {"error": "画像を受信できませんでした。"})
            if path == "api/timing":
                return self.save_timing(raw)
            suffix = image_suffix(raw)
            if suffix is None:
                return self.send_json(415, {"error": "JPEG・PNG・HEICで撮影してください。"})
            if not recognition_lock.acquire(blocking=False):
                return self.send_json(503, {"error": "Macで別のレシートを読み取り中です。"})
            try:
                items, vision_ms = recognize(raw, suffix)
            except Exception as error:
                print("scan_error", type(error).__name__, flush=True)
                return self.send_json(500, {"error": "Macで画像を読み取れませんでした。"})
            finally:
                recognition_lock.release()
            trial = secrets.token_hex(12)
            with metrics_lock:
                if len(trials) >= 100:
                    trials.pop(next(iter(trials)))
                trials[trial] = vision_ms
            self.send_json(200, {"items": items, "visionMs": vision_ms,
                                "id": hashlib.sha256(raw).hexdigest(), "trial": trial})

        def save_timing(self, raw):
            try:
                data = json.loads(raw)
                elapsed, count, trial = data["elapsed"], data["items"], data["trial"]
                if (not isinstance(trial, str) or type(elapsed) is not int or type(count) is not int
                        or not 0 <= elapsed <= 120000 or not 0 <= count <= 1000):
                    raise ValueError
            except (ValueError, TypeError, KeyError):
                return self.send_json(400, {"error": "計測値を保存できませんでした。"})
            with metrics_lock:
                vision_ms = trials.pop(trial, None)
                if vision_ms is None:
                    return self.send_json(409, {"error": "計測は受領済み、または期限切れです。"})
                print(json.dumps({"elapsedMs": elapsed, "visionMs": vision_ms, "items": count}), flush=True)
            self.send_json(200, {"ok": True})

    return Handler


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("interface", type=ipaddress.IPv4Interface)
    parser.add_argument("--port", type=int, default=8806)
    parser.add_argument("--warmup", type=Path, required=True, help="撮影確認用の架空レシート")
    args = parser.parse_args()
    ip = args.interface.ip
    private_ranges = tuple(map(ipaddress.ip_network, ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")))
    if not any(args.interface.network.subnet_of(network) for network in private_ranges):
        parser.error("信頼できるプライベートLANのアドレスとネットマスクを指定してください。")

    class LocalServer(ThreadingHTTPServer):
        def verify_request(self, request, client):
            return ipaddress.ip_address(client[0]) in args.interface.network

    host = f"{ip}:{args.port}"
    prefix = "/" + secrets.token_urlsafe(18) + "/"
    warmup = args.warmup.read_bytes()
    suffix = image_suffix(warmup)
    if suffix is None or len(warmup) > MAX_IMAGE_BYTES:
        parser.error("準備用の架空JPEG・PNG・HEICを指定してください。")
    items, warm_ms = recognize(warmup, suffix)
    if not items:
        parser.error("Macの事前認識が完了しませんでした。")
    with LocalServer((str(ip), args.port), handler(prefix, host)) as server:
        print(f"READY {warm_ms} ms http://{host}{prefix}", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    main()

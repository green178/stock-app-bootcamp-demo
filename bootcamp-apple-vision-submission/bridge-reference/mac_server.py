#!/usr/bin/env python3
"""Local iPhone -> Mac (Apple Vision) OCR bridge. No cloud APIs, no image retention.

Open the locally served page on a phone sharing a trusted Wi-Fi with the Mac.
"""
from __future__ import annotations
import argparse
import html
import io
import json
import os
import secrets
import socket
import subprocess
import tempfile
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from receipt_local import recognize_apple, parse

BASE = Path(__file__).resolve().parent
MAX_IMAGE_BYTES = 14 * 1024 * 1024


def wifi_ip() -> str:
    # On Macs the Wi-Fi adapter is commonly en0; on some machines en1.
    for interface in ("en0", "en1", "en2", "en3", "en4"):
        try:
            out = subprocess.run(["ipconfig", "getifaddr", interface], capture_output=True,
                                 text=True, timeout=2)
            address = out.stdout.strip()
            if out.returncode == 0 and address and address.count(".") == 3:
                if address.startswith(("192.168.", "10.")) or address.startswith("172."):
                    return address
        except (OSError, subprocess.TimeoutExpired):
            pass
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("192.0.2.1", 1))  # connection chooses an interface; no packet sent
        ip = s.getsockname()[0]
        s.close()
        return ip
    except OSError:
        return "127.0.0.1"


def make_qr_svg(value: str) -> str:
    try:
        import qrcode
        qr = qrcode.QRCode(border=3, box_size=6, error_correction=qrcode.constants.ERROR_CORRECT_M)
        qr.add_data(value)
        qr.make(fit=True)
        grid = qr.get_matrix()
        unit = 6
        length = len(grid) * unit
        pixels = ''.join(
            f'<rect x="{x * unit}" y="{y * unit}" width="{unit}" height="{unit}"/>'
            for y, row in enumerate(grid) for x, dark in enumerate(row) if dark
        )
        return (f'<svg viewBox="0 0 {length} {length}" width="220" height="220" '
                'xmlns="http://www.w3.org/2000/svg" role="img" aria-label="スマホ用QRコード">'
                f'<rect width="{length}" height="{length}" fill="white"/>'
                f'<g fill="black">{pixels}</g></svg>')
    except ImportError:
        return '<p>QRコードがありません。下のURLをSafariに入力してください。</p>'


def image_suffix(data: bytes) -> str | None:
    if data.startswith(b'\xff\xd8\xff'):
        return '.jpg'
    if data.startswith(b'\x89PNG\r\n\x1a\n'):
        return '.png'
    if len(data) > 16 and data[4:8] == b'ftyp' and data[8:12] in (b'heic', b'heix', b'hevc', b'hevx', b'mif1', b'msf1'):
        return '.heic'
    return None


def build_handler(token: str, phone_url: str):
    template = (BASE / "iphone_capture.html").read_text(encoding="utf-8")
    qr_html = make_qr_svg(phone_url)
    page = template.replace('<!--QR-->', qr_html).replace('<!--PHONE_URL-->', html.escape(phone_url, quote=True))
    page = page.replace('<!--TOKEN-->', token)

    class Handler(BaseHTTPRequestHandler):
        server_version = "LocalReceipt/1.0"
        def log_message(self, fmt, *args):
            # Don't log URL token, camera images, or receipt content.
            return

        def _send_json(self, status: int, obj: dict):
            data = json.dumps(obj, ensure_ascii=False).encode('utf-8')
            self.send_response(status)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(data)))
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.end_headers()
            self.wfile.write(data)

        def _authorized(self):
            qs = parse_qs(urlsplit(self.path).query)
            return secrets.compare_digest(qs.get('t', [''])[0], token)

        def do_GET(self):
            if urlsplit(self.path).path != '/' or not self._authorized():
                self._send_json(403, {'error':'アクセス用のQRコードから開いてください。'})
                return
            content = page.encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(content)))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('Referrer-Policy', 'no-referrer')
            self.send_header('Content-Security-Policy', "default-src 'none'; img-src 'self' blob: data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; base-uri 'none'")
            self.end_headers()
            self.wfile.write(content)

        def do_POST(self):
            if urlsplit(self.path).path != '/api/scan' or not self._authorized():
                self._send_json(403, {'error':'アクセスが許可されていません。'})
                return
            try:
                length = int(self.headers.get('Content-Length','0'))
            except ValueError:
                length = 0
            if length <= 0 or length > MAX_IMAGE_BYTES:
                self._send_json(413, {'error':'写真が大きすぎます（14MB以内）。'} )
                return
            raw = self.rfile.read(length)
            suffix = image_suffix(raw)
            if suffix is None:
                self._send_json(415, {'error':'画像形式を判別できませんでした。JPEG、PNG、HEICで試してください。'})
                return
            tmp_name = None
            try:
                with tempfile.NamedTemporaryFile(prefix='receipt_vision_', suffix=suffix, delete=False) as tmp:
                    tmp.write(raw)
                    tmp_name = tmp.name
                blocks = recognize_apple(Path(tmp_name))
                data = parse(blocks)
                data['engine'] = 'apple_vision_on_mac'
                self._send_json(200, data)
            except Exception as err:
                # Full stack traces can contain private environment information; keep response short.
                self._send_json(500, {'error':f'Macの文字認識に失敗しました（{type(err).__name__}）。ターミナルの表示を確認してください。'})
                print('文字認識エラー:', repr(err), flush=True)
            finally:
                if tmp_name:
                    try: os.unlink(tmp_name)
                    except OSError: pass
    return Handler


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--port', type=int, default=8765)
    ap.add_argument('--lan-ip', default='')
    args = ap.parse_args()
    token = secrets.token_urlsafe(18)
    local_ip = args.lan_ip or wifi_ip()
    phone_url = f'http://{local_ip}:{args.port}/?t={token}'
    mac_url = f'http://127.0.0.1:{args.port}/?t={token}'
    httpd = ThreadingHTTPServer(('0.0.0.0',args.port), build_handler(token, phone_url))
    print('\n📷 iPhone → Mac のレシート読み取りを起動しました。')
    print('① MacとiPhoneを同じ信頼できるWi-Fiにつないでください。')
    print('② Macに開く画面のQRコードをiPhoneカメラで読み取ってください。')
    print('③ iPhoneの画面からレシート撮影を行えます。')
    print('※ Macをスリープさせないでください。終了はターミナルで Control + C。')
    print(f'スマホで開くURL: {phone_url}\n')
    threading.Timer(0.7, lambda:webbrowser.open(mac_url)).start()
    try: httpd.serve_forever(poll_interval=.2)
    except KeyboardInterrupt: pass
    finally:
        httpd.server_close()
        print('\n停止しました。')

if __name__ == '__main__': main()

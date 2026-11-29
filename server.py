"""
WindFlow AI ローカルサーバー
- 静的ファイル配信（index.html, js/, css/）
- POST /api/omr : アップロードされたPDFを Audiveris で MusicXML に高精度変換して返す
- GET  /api/omr/status : Audiveris の利用可否を返す
"""
import http.server
import json
import os
import shutil
import socketserver
import subprocess
import tempfile
import zipfile
from pathlib import Path

PORT = 8080
BASE_DIR = Path(__file__).resolve().parent


def find_audiveris():
    candidates = [
        shutil.which("Audiveris"),
        shutil.which("audiveris"),
        r"C:\Program Files\Audiveris\Audiveris.exe",
        r"C:\Program Files\Audiveris\bin\Audiveris.bat",
        r"C:\Program Files (x86)\Audiveris\Audiveris.exe",
        r"C:\Program Files (x86)\Audiveris\bin\Audiveris.bat",
    ]
    for c in candidates:
        if c and os.path.isfile(c):
            return c
    return None


def extract_musicxml_from_dir(out_dir: Path) -> str:
    # .mxl (圧縮MusicXML) を優先探索
    mxl_files = sorted(out_dir.rglob("*.mxl"))
    if mxl_files:
        with zipfile.ZipFile(mxl_files[0], "r") as zf:
            xml_names = [
                n for n in zf.namelist()
                if n.lower().endswith((".xml", ".musicxml")) and not n.upper().startswith("META-INF/")
            ]
            if xml_names:
                return zf.read(xml_names[0]).decode("utf-8", errors="replace")

    # 非圧縮 .musicxml / .xml
    for ext in ("*.musicxml", "*.xml"):
        files = sorted(out_dir.rglob(ext))
        if files:
            return files[0].read_text(encoding="utf-8", errors="replace")

    raise RuntimeError("Audiverisの出力からMusicXMLファイルが見つかりませんでした。")


class WindFlowHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(BASE_DIR), **kwargs)

    def send_json(self, status: int, payload: dict):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/api/omr/status":
            exe = find_audiveris()
            self.send_json(200, {"available": bool(exe), "path": exe or ""})
            return
        super().do_GET()

    def do_POST(self):
        if self.path != "/api/omr":
            self.send_json(404, {"error": "Not Found"})
            return

        exe = find_audiveris()
        if not exe:
            self.send_json(503, {"error": "Audiverisが見つかりません。インストール完了後に再試行してください。"})
            return

        content_len = int(self.headers.get("Content-Length", "0"))
        if content_len <= 0 or content_len > 30 * 1024 * 1024:
            self.send_json(400, {"error": "PDFファイルサイズが不正です（最大30MB）。"})
            return

        pdf_bytes = self.rfile.read(content_len)
        with tempfile.TemporaryDirectory(prefix="windflow_omr_") as tmp:
            tmp_path = Path(tmp)
            input_pdf = tmp_path / "score.pdf"
            out_dir = tmp_path / "out"
            out_dir.mkdir(parents=True, exist_ok=True)
            input_pdf.write_bytes(pdf_bytes)

            cmd = [exe, "-batch", "-export", "-output", str(out_dir), str(input_pdf)]
            try:
                proc = subprocess.run(
                    cmd,
                    capture_output=True,
                    text=True,
                    timeout=180,
                    encoding="utf-8",
                    errors="replace",
                )
            except subprocess.TimeoutExpired:
                self.send_json(504, {"error": "Audiverisの変換がタイムアウトしました（180秒）。"})
                return
            except Exception as e:
                self.send_json(500, {"error": f"Audiveris実行エラー: {e}"})
                return

            try:
                xml_text = extract_musicxml_from_dir(out_dir)
                self.send_json(200, {"musicxml": xml_text, "engine": "audiveris"})
            except Exception as e:
                detail = (proc.stderr or proc.stdout or "")[-300:]
                self.send_json(500, {"error": f"{e} {detail}".strip()})


class ReusableTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


if __name__ == "__main__":
    with ReusableTCPServer(("127.0.0.1", PORT), WindFlowHandler) as httpd:
        print(f"WindFlow AI server running at http://localhost:{PORT} (Audiveris: {find_audiveris()})")
        httpd.serve_forever()

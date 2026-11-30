"""
WindFlow AI ローカルサーバー
- 静的ファイル配信（index.html, js/, css/, arrangements/）
- POST /api/omr : アップロードされたPDFを Audiveris で MusicXML に高精度変換して返す
- GET  /api/omr/status : Audiveris の利用可否を返す
- POST /api/arrange-duo : Antigravity CLI (agy) 経由でフルート2管アレンジを生成する（APIキー不要）
- GET  /api/arrange-duo/status : agy CLI / MuseScore 4 の利用可否を返す
"""
import base64
import http.server
import json
import os
import re
import shutil
import socketserver
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

PORT = 8080
BASE_DIR = Path(__file__).resolve().parent
ARRANGEMENTS_DIR = BASE_DIR / "arrangements"


def sync_files_to_local_gdrive(folder_name: str, files: list[Path]) -> Path | None:
    """ローカルの Google Drive 同期フォルダが存在する場合、生成ファイルを確実に保存する"""
    existing = [f for f in files if f.exists()]
    if not existing:
        return None
    try:
        scripts_dir = BASE_DIR / ".agents" / "skills" / "flute-duo-arranger" / "scripts"
        if str(scripts_dir) not in sys.path:
            sys.path.insert(0, str(scripts_dir))
        from render_ensemble import find_local_gdrive_windflow

        local_root = find_local_gdrive_windflow()
        if local_root is None:
            return None
        target_dir = local_root / folder_name
        target_dir.mkdir(parents=True, exist_ok=True)
        for f in existing:
            shutil.copy2(f, target_dir / f.name)
        return target_dir
    except Exception as e:
        print(f"[WARN] Google Drive ローカル同期フォルダへの保存に失敗: {e}")
        return None

ENSEMBLE_PRESETS = {
    "2": (2, "フルート二重奏（Flute 1, Flute 2）"),
    "3": (3, "フルート三重奏（Flute 1, Flute 2, Flute 3）"),
    "4": (4, "フルート四重奏（Flute 1, Flute 2, Flute 3, Flute 4）"),
    "5": (5, "フルート五重奏（Flute 1〜Flute 5）"),
    "flute_alto": (2, "フルート二重奏（Flute + Alto Flute [in G, 移調-5]）"),
    "flute_bass": (2, "フルート二重奏（Flute + Bass Flute [8vb, 移調-12]）"),
    "flute_alto_bass": (3, "フルート三重奏（Flute + Alto Flute [in G] + Bass Flute [8vb]）"),
    "flute2_alto_bass": (4, "フルート四重奏（Flute 1, Flute 2 + Alto Flute [in G] + Bass Flute [8vb]）"),
    "bigband": (
        17,
        "標準ジャズ・ビッグバンド（Alto Sax 1-2, Tenor Sax 1-2, Baritone Sax, Trumpet 1-4, Trombone 1-3, Bass Trombone, Guitar, Piano, Acoustic Bass, Drum Set）",
    ),
}


def extract_part_names(score_xml_path: Path, files: dict[str, str] | None = None) -> dict[str, str]:
    """_score.musicxml の <part-name> を読み取り パートPDFキー -> パート名 の辞書を返す"""
    names: dict[str, str] = {}
    if not score_xml_path.exists():
        return names
    try:
        root = ET.parse(score_xml_path).getroot()
        part_list = root.find("part-list")
        if part_list is not None:
            file_keys = set(files.keys()) if files else set()
            for idx, sp in enumerate(part_list.findall("score-part"), start=1):
                pname = (sp.findtext("part-name") or "").strip()
                if not pname:
                    continue
                safe = re.sub(r"[^a-zA-Z0-9_-]+", "_", pname).strip("_") or f"Part_{idx}"
                for cand in (f"{safe}.pdf", f"{safe}_{idx}.pdf", f"part{idx}.pdf", f"flute{idx}.pdf"):
                    if not file_keys or cand in file_keys:
                        names[cand] = pname
                        break
    except Exception:
        pass
    return names


def collect_arrangement_files(target_dir: Path, stem: str) -> dict[str, str]:
    files: dict[str, str] = {}
    fixed_suffixes = (
        "_score.musicxml",
        "_score.mscz",
        "_score.pdf",
        "_score.mp3",
        "_score.mp4",
        "_summary.txt",
    )
    for suffix in fixed_suffixes:
        p = target_dir / f"{stem}{suffix}"
        if p.exists():
            files[suffix.lstrip("_")] = f"/arrangements/{stem}/{p.name}"
    prefix = f"{stem}_"
    for p in sorted(target_dir.glob(f"{stem}_*.pdf")):
        if p.name == f"{stem}_score.pdf":
            continue
        key = p.name[len(prefix):]
        files[key] = f"/arrangements/{stem}/{p.name}"
    return files


def find_agy():
    candidates = [
        shutil.which("agy"),
        os.path.join(os.environ.get("LOCALAPPDATA", ""), "agy", "bin", "agy.exe"),
    ]
    for c in candidates:
        if c and os.path.isfile(c):
            return c
    return None


def find_musescore():
    candidates = [
        shutil.which("MuseScore4"),
        shutil.which("mscore"),
        r"C:\Program Files\MuseScore 4\bin\MuseScore4.exe",
        r"C:\Program Files (x86)\MuseScore 4\bin\MuseScore4.exe",
    ]
    for c in candidates:
        if c and os.path.isfile(c):
            return c
    return None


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


def run_flute_duo_agy(
    agy_exe: str,
    input_path: Path,
    ensemble_desc: str,
    style: str,
    level: str,
    role: str,
    structure: str,
    transpose: str,
    tempo: str,
    chords: str,
    articulation: str,
) -> str:
    stem = input_path.stem
    score_xml_path = input_path.parent / f"{stem}_score.musicxml"
    summary_txt_path = input_path.parent / f"{stem}_summary.txt"
    is_xml = input_path.suffix.lower() in (".musicxml", ".xml", ".mxl")
    read_hint = (
        "入力は MusicXML のため、Python で音符・拍子・調号・コードを直接解析してください（PDF画像処理は不要）。"
        if is_xml
        else "入力は PDF のため、内容を正確に読み取ってからアレンジしてください。"
    )
    is_flexible_melody = any(
        k in style
        for k in ("ジャズ", "ボサノバ", "ケルト", "ラグタイム", "ネスティコ", "ベルソン", "ミラー", "グッド", "リッチ", "シュナイダー", "ジョーンズ", "ビッグバンド")
    )
    melody_rule = (
        "主旋律は原曲の骨格を保ちつつ、このスタイルらしいシンコペーション・フェイク・装飾等の変化を加えて構いません。"
        if is_flexible_melody
        else "主旋律（原曲メロディ）の音高・リズムは改変せず忠実に維持してください（移調は全曲一律のみ、伴奏・対旋律側でアレンジを表現すること）。"
    )
    prompt = (
        f"flute-duo-arranger スキルを使って、次の入力から {ensemble_desc} のアレンジを作成してください。\n"
        f"- 入力ファイル: {input_path}\n"
        f"- 出力スコアMusicXML: {score_xml_path}\n"
        f"- 出力アレンジ概要テキスト: {summary_txt_path}\n"
        f"- 編成: {ensemble_desc}\n"
        f"- スタイル: {style}\n"
        f"- 難易度: {level}\n"
        f"- 役割分担: {role}\n"
        f"- 構成指定: {structure}\n"
        f"- 移調（キー）: {transpose}\n"
        f"- テンポ: {tempo}\n"
        f"- 譜面上のコード表示: {chords}\n"
        f"- 強弱・アーティキュレーション: {articulation}\n"
        f"- 主旋律の方針: {melody_rule}\n"
        f"高速化ルール: ask_question は呼ばず、{read_hint} "
        f"styles.md の移調・音域ルール（Alto Flute は in G / chromatic -5、Bass Flute は 8vb / chromatic -12）に従い、"
        f"{score_xml_path} と、アレンジの概要を400字程度の日本語でまとめた {summary_txt_path} を作成し、"
        f"次の1コマンドでパート分割・検証・MuseScore4書き出し・Google Drive保存を一括完了してください:\n"
        f'python .agents/skills/flute-duo-arranger/scripts/render_ensemble.py "{score_xml_path}" --level {level}'
    )
    cmd = [
        agy_exe,
        "-p",
        prompt,
        "--model",
        "gemini-4-hydrogen-low",
        "--output-format",
        "json",
        "--dangerously-skip-permissions",
    ]
    proc = subprocess.run(
        cmd,
        cwd=str(BASE_DIR),
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        timeout=900,
        encoding="utf-8",
        errors="replace",
    )
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout or "").strip()
        raise RuntimeError(f"agy 実行失敗 (code {proc.returncode}): {detail[-400:]}")
    return proc.stdout.strip()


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
        if self.path == "/api/arrangements":
            items = []
            if ARRANGEMENTS_DIR.exists():
                for d in sorted(ARRANGEMENTS_DIR.iterdir(), key=lambda p: p.stat().st_mtime, reverse=True):
                    if not d.is_dir():
                        continue
                    stem = d.name
                    files = collect_arrangement_files(d, stem)
                    if files:
                        part_names = extract_part_names(d / f"{stem}_score.musicxml", files)
                        sum_p = d / f"{stem}_summary.txt"
                        summary_text = sum_p.read_text(encoding="utf-8", errors="replace").strip() if sum_p.exists() else ""
                        meta_p = d / f"{stem}_meta.json"
                        style_val = ""
                        if meta_p.exists():
                            try:
                                style_val = json.loads(meta_p.read_text(encoding="utf-8")).get("style", "")
                            except Exception:
                                pass
                        items.append({
                            "name": stem,
                            "files": files,
                            "part_names": part_names,
                            "summary_text": summary_text,
                            "style": style_val,
                        })
            self.send_json(200, {"arrangements": items})
            return
        if self.path == "/api/omr/status":
            exe = find_audiveris()
            self.send_json(200, {"available": bool(exe), "path": exe or ""})
            return
        if self.path == "/api/arrange-duo/status":
            agy = find_agy()
            ms = find_musescore()
            self.send_json(
                200,
                {
                    "available": bool(agy) and bool(ms),
                    "agy": bool(agy),
                    "agy_path": agy or "",
                    "musescore": bool(ms),
                    "musescore_path": ms or "",
                },
            )
            return
        super().do_GET()

    def do_DELETE(self):
        if not self.path.startswith("/api/arrangements/"):
            self.send_json(404, {"error": "Not Found"})
            return
        name = self.path.removeprefix("/api/arrangements/").strip("/")
        if not name or "/" in name or "\\" in name or ".." in name:
            self.send_json(400, {"error": "不正なアレンジ名です。"})
            return
        target = ARRANGEMENTS_DIR / name
        if not target.exists() or not target.is_dir():
            self.send_json(404, {"error": "対象のアレンジが見つかりません。"})
            return
        shutil.rmtree(target)
        self.send_json(200, {"deleted": name})

    def do_POST(self):
        if self.path == "/api/arrange-duo":
            self.handle_arrange_duo()
            return
        if self.path == "/api/make-video":
            self.handle_make_video()
            return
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

    def handle_arrange_duo(self):
        agy_exe = find_agy()
        if not agy_exe:
            self.send_json(503, {"error": "Antigravity CLI (agy) が見つかりません。"})
            return

        content_len = int(self.headers.get("Content-Length", "0"))
        if content_len <= 0 or content_len > 40 * 1024 * 1024:
            self.send_json(400, {"error": "リクエストサイズが不正です（最大40MB）。"})
            return

        try:
            payload = json.loads(self.rfile.read(content_len).decode("utf-8"))
            file_b64 = payload.get("file_base64") or payload["pdf_base64"]
            file_bytes = base64.b64decode(file_b64)
        except Exception as e:
            self.send_json(400, {"error": f"JSON / ファイルデコードエラー: {e}"})
            return

        orig_name = Path(payload.get("filename", "lead_sheet.pdf"))
        ext = orig_name.suffix.lower()
        if ext not in (".pdf", ".musicxml", ".xml", ".mxl"):
            self.send_json(400, {"error": "対応していないファイル形式です（PDF / MusicXML / XML / MXL のみ）。"})
            return

        raw_name = orig_name.stem
        safe_stem = re.sub(r"[^a-zA-Z0-9_-]+", "_", raw_name).strip("_") or "lead_sheet"
        out_dir = ARRANGEMENTS_DIR / safe_stem
        out_dir.mkdir(parents=True, exist_ok=True)
        input_path = out_dir / f"{safe_stem}{ext}"
        input_path.write_bytes(file_bytes)

        ensemble_key = str(payload.get("ensemble") or payload.get("ensemble_size") or "2")
        if ensemble_key in ENSEMBLE_PRESETS:
            _, ensemble_desc = ENSEMBLE_PRESETS[ensemble_key]
        else:
            ensemble_desc = "フルート二重奏（Flute 1, Flute 2）"

        style = payload.get("style", "クラシック・室内楽風")
        level = payload.get("level", "star2")
        role = payload.get("role", "掛け合い多め")
        structure = payload.get("structure", "短いイントロ・エンディングを追加")
        transpose = payload.get("transpose", "フルート向け最適キーへ自動移調（吹きやすい調を優先）")
        tempo = payload.get("tempo", "原曲準拠")
        chords = payload.get("chords", "スタイルに合わせる")
        articulation = payload.get("articulation", "表現重視（スラー・強弱・ブレス詳細）")

        try:
            agent_reply = run_flute_duo_agy(
                agy_exe, input_path, ensemble_desc, style, level, role, structure,
                transpose, tempo, chords, articulation,
            )
        except subprocess.TimeoutExpired:
            self.send_json(504, {"error": "agy の処理がタイムアウトしました（900秒）。"})
            return
        except Exception as e:
            self.send_json(500, {"error": f"agy 実行エラー: {e}"})
            return

        meta_path = out_dir / f"{safe_stem}_meta.json"
        meta_path.write_text(
            json.dumps(
                {
                    "style": style,
                    "level": level,
                    "ensemble": ensemble_desc,
                    "role": role,
                    "structure": structure,
                    "transpose": transpose,
                    "tempo": tempo,
                },
                ensure_ascii=False,
                indent=2,
            ),
            encoding="utf-8",
        )

        files = collect_arrangement_files(out_dir, safe_stem)

        summary_txt_path = out_dir / f"{safe_stem}_summary.txt"
        if not summary_txt_path.exists():
            fallback_sum = f"【編成】{ensemble_desc}\n【スタイル】{style}\n【役割分担】{role}\n【構成】{structure}"
            summary_txt_path.write_text(fallback_sum, encoding="utf-8")
            files["summary.txt"] = f"/arrangements/{safe_stem}/{summary_txt_path.name}"
        summary_text = summary_txt_path.read_text(encoding="utf-8", errors="replace").strip()

        sync_targets = [
            out_dir / f"{safe_stem}{suffix}"
            for suffix in ("_score.musicxml", "_summary.txt", "_score.mscz", "_score.pdf", "_score.mp3")
        ]
        for p in sorted(out_dir.glob(f"{safe_stem}_*.pdf")):
            if p.name != f"{safe_stem}_score.pdf":
                sync_targets.append(p)
        gdrive_dir = sync_files_to_local_gdrive(safe_stem, sync_targets)

        score_xml_path = out_dir / f"{safe_stem}_score.musicxml"
        part_names = extract_part_names(score_xml_path, files)
        musicxml = score_xml_path.read_text(encoding="utf-8", errors="replace") if score_xml_path.exists() else ""
        self.send_json(
            200,
            {
                "name": safe_stem,
                "files": files,
                "part_names": part_names,
                "summary_text": summary_text,
                "style": style,
                "musicxml": musicxml,
                "summary": agent_reply,
                "gdrive_dir": str(gdrive_dir) if gdrive_dir else "",
            },
        )

    def handle_make_video(self):
        content_len = int(self.headers.get("Content-Length", "0"))
        if content_len <= 0 or content_len > 1024 * 1024:
            self.send_json(400, {"error": "リクエストサイズが不正です。"})
            return
        try:
            payload = json.loads(self.rfile.read(content_len).decode("utf-8"))
            name = str(payload.get("name", "")).strip()
            req_style = str(payload.get("style", "")).strip()
        except Exception as e:
            self.send_json(400, {"error": f"JSONパースエラー: {e}"})
            return

        if not name or "/" in name or "\\" in name or ".." in name:
            self.send_json(400, {"error": "不正なアレンジ名です。"})
            return

        agy_exe = find_agy()
        if not agy_exe:
            self.send_json(503, {"error": "Antigravity CLI (agy) が見つかりません。"})
            return

        target_dir = ARRANGEMENTS_DIR / name
        mp3_path = target_dir / f"{name}_score.mp3"
        out_mp4 = target_dir / f"{name}_score.mp4"
        scenes_dir = target_dir / "scenes"
        scenes_dir.mkdir(parents=True, exist_ok=True)
        if not mp3_path.exists():
            self.send_json(404, {"error": "MP3ファイルが見つかりません。先にアレンジを生成してください。"})
            return

        # 既存の古いMP4・シーン画像を削除し、確実に新規生成させる
        if out_mp4.exists():
            out_mp4.unlink()
        for old_img in scenes_dir.glob("*"):
            if old_img.is_file():
                old_img.unlink()

        meta_path = target_dir / f"{name}_meta.json"
        if not req_style and meta_path.exists():
            try:
                req_style = json.loads(meta_path.read_text(encoding="utf-8")).get("style", "")
            except Exception:
                pass
        if not req_style:
            req_style = "クラシック・室内楽風"

        summary_path = target_dir / f"{name}_summary.txt"
        summary_hint = ""
        if summary_path.exists():
            summary_hint = summary_path.read_text(encoding="utf-8", errors="replace").strip()[:400]

        script = BASE_DIR / ".agents" / "skills" / "flute-duo-arranger" / "scripts" / "make_music_video.py"
        mv_prompt = (
            f"曲「{name}」（スタイル: {req_style}）のミュージックビデオ用シーン画像を4枚生成し、MP4動画を作成してください。\n"
            f"曲の雰囲気・概要: {summary_hint or req_style}\n"
            f"重要: ユーザーへの確認・案内・提案の返答だけで終わらず、必ず今すぐ以下の手順をツールで実行してください。\n"
            f"1. generate_image ツールを4回使い、曲名と曲調に合う「風景・建物・人物・物・動物」などを取り入れた、"
            f"文字・楽譜・透かしを一切含まない美しい16:9のシネマティック画像を4枚生成する。\n"
            f"2. run_command で、生成された4枚の画像を {scenes_dir} に scene_01.png 〜 scene_04.png としてコピーする。\n"
            f"3. run_command で次のコマンドを実行して MP4 を書き出し、Google Drive フォルダへ保存する:\n"
            f'python "{script}" "{mp3_path}" --scenes-dir "{scenes_dir}" --out "{out_mp4}" --gdrive'
        )
        cmd = [
            agy_exe,
            "-p",
            mv_prompt,
            "--model",
            "gemini-4-hydrogen-low",
            "--output-format",
            "json",
            "--dangerously-skip-permissions",
        ]

        warning_msg = ""
        try:
            proc = subprocess.run(
                cmd,
                cwd=str(BASE_DIR),
                stdin=subprocess.DEVNULL,
                capture_output=True,
                text=True,
                timeout=600,
                encoding="utf-8",
                errors="replace",
            )
            if not out_mp4.exists():
                # 途中まで生成された画像があればそれを使い、0枚なら曲調別フォールバック風景で生成する
                has_scenes = any(scenes_dir.glob("*.png")) or any(scenes_dir.glob("*.jpg"))
                fb_cmd = [
                    "python",
                    str(script),
                    str(mp3_path),
                    "--scenes-dir",
                    str(scenes_dir),
                    "--out",
                    str(out_mp4),
                    "--style",
                    req_style,
                    "--allow-fallback",
                ]
                fb_proc = subprocess.run(fb_cmd, cwd=str(BASE_DIR), capture_output=True, text=True, timeout=300, encoding="utf-8", errors="replace")
                if fb_proc.returncode != 0 or not out_mp4.exists():
                    detail = (proc.stderr or proc.stdout or fb_proc.stderr or "").strip()[-300:]
                    self.send_json(500, {"error": f"MP4生成エラー: {detail}"})
                    return
                # フォールバック時もローカル同期フォルダ優先で Google Drive へ保存する
                synced_dir = sync_files_to_local_gdrive(name, [out_mp4])
                if synced_dir is None:
                    up_prompt = (
                        f"次の1コマンドだけを実行して {out_mp4.name} を Google Drive へ保存してください:\n"
                        f'python -c "import sys; sys.path.insert(0, \'.agents/skills/flute-duo-arranger/scripts\'); '
                        f'from pathlib import Path; from render_ensemble import DEFAULT_GDRIVE_PARENT, upload_to_gdrive; '
                        f'upload_to_gdrive([Path(r\'{out_mp4}\')], \'{name}\', DEFAULT_GDRIVE_PARENT)"'
                    )
                    subprocess.run(
                        [agy_exe, "-p", up_prompt, "--model", "gemini-4-hydrogen-low", "--dangerously-skip-permissions"],
                        cwd=str(BASE_DIR),
                        stdin=subprocess.DEVNULL,
                        capture_output=True,
                        text=True,
                        timeout=180,
                        encoding="utf-8",
                        errors="replace",
                    )
                if not has_scenes:
                    out_text = (proc.stdout or "") + (proc.stderr or "")
                    if "429" in out_text or "RESOURCE_EXHAUSTED" in out_text:
                        warning_msg = "AI画像生成のクォータ上限（429）に達していたため、曲調に合わせた風景シルエット映像でMVを作成しました。"
            else:
                sync_files_to_local_gdrive(name, [out_mp4])
        except subprocess.TimeoutExpired:
            self.send_json(504, {"error": "MV生成がタイムアウトしました（600秒）。"})
            return
        except Exception as e:
            self.send_json(500, {"error": f"MP4生成エラー: {e}"})
            return

        self.send_json(200, {"video": f"/arrangements/{name}/{out_mp4.name}", "warning": warning_msg})


class ReusableTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


if __name__ == "__main__":
    with ReusableTCPServer(("127.0.0.1", PORT), WindFlowHandler) as httpd:
        print(f"WindFlow AI server running at http://localhost:{PORT} (Audiveris: {find_audiveris()})")
        httpd.serve_forever()

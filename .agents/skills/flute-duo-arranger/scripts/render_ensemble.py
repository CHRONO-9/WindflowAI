#!/usr/bin/env python3
"""
スコア用 MusicXML (*_score.musicxml) から以下を一括実行するスクリプト:
1. パートごとの MusicXML (*_flute1.musicxml 〜 *_fluteN.musicxml) を自動切り出し
2. 難易度別音域チェック (validate_flute_musicxml)
3. MuseScore 4 で .mscz / スコアPDF / パート譜PDF / リアルMP3 を一括書き出し
"""

import argparse
import copy
import os
import re
import shutil
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))
from validate_flute_musicxml import LEVEL_RANGES, check_file  # noqa: E402

DIFFICULTY_STAMP_LABELS = {
    "star1": "初級：★☆☆☆☆",
    "star2": "初中級：★★☆☆☆",
    "star3": "中級：★★★☆☆",
    "star4": "中上級：★★★★☆",
    "star5": "上級：★★★★★",
    "beginner": "初中級：★★☆☆☆",
    "advanced": "中上級：★★★★☆",
}


def find_japanese_font() -> str | None:
    for p in (
        r"C:\Windows\Fonts\YuGothM.ttc",
        r"C:\Windows\Fonts\meiryo.ttc",
        r"C:\Windows\Fonts\msgothic.ttc",
    ):
        if os.path.isfile(p):
            return p
    return None


def stamp_difficulty_on_pdf(pdf_path: Path, level: str) -> None:
    """生成されたPDFの最終ページ右下に難易度を記載する"""
    import pymupdf

    label = DIFFICULTY_STAMP_LABELS.get(level, "初中級：★★☆☆☆")
    font_file = find_japanese_font()
    doc = pymupdf.open(pdf_path)
    try:
        if len(doc) == 0:
            return
        page = doc[-1]
        fontsize = 10
        margin_x = 36
        margin_y = 24
        if font_file:
            font = pymupdf.Font(fontfile=font_file)
            text_w = font.text_length(label, fontsize=fontsize)
            page.insert_font(fontname="jpfont", fontfile=font_file)
            fontname = "jpfont"
        else:
            text_w = len(label) * fontsize
            fontname = "helv"

        pos = pymupdf.Point(page.rect.width - margin_x - text_w, page.rect.height - margin_y)
        page.insert_text(pos, label, fontname=fontname, fontsize=fontsize, color=(0.2, 0.2, 0.2))
        try:
            doc.subset_fonts()
        except Exception:
            pass
        tmp_path = pdf_path.with_suffix(".tmp.pdf")
        doc.save(tmp_path, garbage=4, deflate=True)
    finally:
        doc.close()
    tmp_path.replace(pdf_path)


def find_musescore() -> str | None:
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


def sanitize_part_filename(pname: str, idx: int) -> str:
    safe = re.sub(r"[^a-zA-Z0-9_-]+", "_", pname.strip()).strip("_")
    return safe or f"Part_{idx}"


def split_parts(score_xml_path: Path) -> list[Path]:
    tree = ET.parse(score_xml_path)
    root = tree.getroot()

    part_list = root.find("part-list")
    if part_list is None:
        raise ValueError("MusicXML に <part-list> が見つかりません。")

    score_parts = {sp.get("id"): sp for sp in part_list.findall("score-part")}
    parts = root.findall("part")
    if not parts:
        raise ValueError("MusicXML に <part> が見つかりません。")

    # 1パート目の1小節目にあるテンポ・発想記号を取得して他パート譜にも引き継ぐ
    first_tempo_dirs = []
    first_m1 = parts[0].find("measure")
    if first_m1 is not None:
        for d in first_m1.findall("direction"):
            if d.find("sound") is not None or d.find(".//metronome") is not None:
                first_tempo_dirs.append(copy.deepcopy(d))

    base_name = score_xml_path.name
    if base_name.endswith("_score.musicxml"):
        stem_prefix = base_name[: -len("_score.musicxml")]
    else:
        stem_prefix = score_xml_path.stem

    out_paths: list[Path] = []
    used_names: set[str] = set()
    for idx, part in enumerate(parts, start=1):
        pid = part.get("id", f"P{idx}")
        part_root = ET.Element(root.tag, root.attrib)

        for child in root:
            if child.tag in ("part-list", "part"):
                continue
            part_root.append(copy.deepcopy(child))

        new_pl = ET.SubElement(part_root, "part-list")
        if pid in score_parts:
            new_pl.append(copy.deepcopy(score_parts[pid]))
            raw_pname = score_parts[pid].findtext("part-name", f"Part {idx}")
        else:
            sp = ET.SubElement(new_pl, "score-part", {"id": pid})
            pn = ET.SubElement(sp, "part-name")
            pn.text = f"Part {idx}"
            raw_pname = pn.text

        part_copy = copy.deepcopy(part)
        if idx > 1 and first_tempo_dirs:
            m1 = part_copy.find("measure")
            if m1 is not None:
                has_sound = any(d.find("sound") is not None for d in m1.findall("direction"))
                if not has_sound:
                    insert_pos = 1 if m1.find("attributes") is not None else 0
                    for offset, td in enumerate(first_tempo_dirs):
                        m1.insert(insert_pos + offset, copy.deepcopy(td))

        part_root.append(part_copy)

        safe_pname = sanitize_part_filename(raw_pname, idx)
        if safe_pname.lower() in used_names:
            safe_pname = f"{safe_pname}_{idx}"
        used_names.add(safe_pname.lower())

        out_path = score_xml_path.parent / f"{stem_prefix}_{safe_pname}.musicxml"
        ET.ElementTree(part_root).write(out_path, encoding="utf-8", xml_declaration=True)
        out_paths.append(out_path)

    return out_paths


DEFAULT_GDRIVE_PARENT = "10a-eexkR-ErebfB4-G6rE8BH-l4YwJce"


def upload_to_gdrive(files: list[Path], folder_name: str, parent_id: str) -> None:
    """Antigravity / agy 環境の gdrive CLI を使って曲ごとのフォルダへ自動アップロードする"""
    gdrive_exe = shutil.which("gdrive")
    if not gdrive_exe:
        print("[INFO] gdrive CLI が現在のシェル環境にないため Google Drive アップロードをスキップします。")
        return

    # 既存フォルダ確認
    ls_proc = subprocess.run(
        [gdrive_exe, "readonly", "ls", parent_id],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=30,
    )
    folder_id = None
    if ls_proc.returncode == 0:
        for line in ls_proc.stdout.splitlines():
            parts = line.split()
            if len(parts) >= 3 and parts[1] == folder_name and "folder" in line:
                folder_id = parts[0]
                break

    if not folder_id:
        mk_proc = subprocess.run(
            [gdrive_exe, "mutate", "mkdir", folder_name, "--parent", parent_id],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=30,
        )
        m = re.search(r"\(ID:\s*([A-Za-z0-9_-]+)\)", mk_proc.stdout or "")
        if m:
            folder_id = m.group(1)
        else:
            print(f"[WARN] Google Drive フォルダ作成に失敗しました: {(mk_proc.stderr or mk_proc.stdout or '').strip()}")
            return

    for f in files:
        if not f.exists():
            continue
        for attempt in range(2):
            up_proc = subprocess.run(
                [gdrive_exe, "mutate", "upload", str(f), "--parent", folder_id],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=120,
            )
            if up_proc.returncode == 0:
                print(f"[OK] Google Drive 保存完了: {f.name}")
                break
            if attempt == 0:
                import time
                time.sleep(2)
        else:
            print(f"[WARN] Google Drive アップロード失敗 ({f.name}): {(up_proc.stderr or up_proc.stdout or '').strip()}")

    print(f"[OK] Google Drive フォルダ: https://drive.google.com/drive/folders/{folder_id}")


def run_musescore_export(ms_exe: str, src: Path, dst: Path) -> None:
    proc = subprocess.run(
        [ms_exe, "-o", str(dst), str(src)],
        capture_output=True,
        text=True,
        timeout=120,
        encoding="utf-8",
        errors="replace",
    )
    if proc.returncode != 0 or not dst.exists():
        detail = (proc.stderr or proc.stdout or "").strip()[-300:]
        raise RuntimeError(f"MuseScore 4 書き出し失敗 ({dst.name}): {detail}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Split parts, validate range, and render MuseScore 4 outputs.")
    parser.add_argument("score_xml", type=Path, help="Path to *_score.musicxml")
    parser.add_argument(
        "--level",
        choices=list(LEVEL_RANGES.keys()),
        default="star2",
        help="Flute playing level (default: star2)",
    )
    parser.add_argument("--skip-render", action="store_true", help="Skip MuseScore 4 rendering")
    parser.add_argument("--gdrive-parent", default=DEFAULT_GDRIVE_PARENT, help="Google Drive parent folder ID")
    parser.add_argument("--no-gdrive", action="store_true", help="Skip Google Drive upload")
    args = parser.parse_args()

    score_xml = args.score_xml.resolve()
    if not score_xml.exists():
        print(f"[ERROR] File not found: {score_xml}", file=sys.stderr)
        sys.exit(2)

    part_xmls = split_parts(score_xml)
    print(f"[OK] パート切り出し完了: {len(part_xmls)} パート")

    range_status = check_file(score_xml, args.level)
    if range_status != 0:
        print("[WARN] 推奨音域外のノートがありますが、書き出しは続行します。")

    if args.skip_render:
        return

    ms_exe = find_musescore()
    if not ms_exe:
        print("[ERROR] MuseScore4.exe が見つかりません。", file=sys.stderr)
        sys.exit(3)

    base_dir = score_xml.parent
    stem_prefix = (
        score_xml.name[: -len("_score.musicxml")]
        if score_xml.name.endswith("_score.musicxml")
        else score_xml.stem
    )

    jobs: list[tuple[Path, Path]] = [
        (score_xml, base_dir / f"{stem_prefix}_score.mscz"),
        (score_xml, base_dir / f"{stem_prefix}_score.pdf"),
        (score_xml, base_dir / f"{stem_prefix}_score.mp3"),
    ]
    for pxml in part_xmls:
        pdf_dst = pxml.with_suffix(".pdf")
        jobs.append((pxml, pdf_dst))

    uploaded_targets: list[Path] = [score_xml]
    summary_txt = base_dir / f"{stem_prefix}_summary.txt"
    if summary_txt.exists():
        uploaded_targets.append(summary_txt)
    for src, dst in jobs:
        run_musescore_export(ms_exe, src, dst)
        if dst.suffix.lower() == ".pdf":
            stamp_difficulty_on_pdf(dst, args.level)
        uploaded_targets.append(dst)
        print(f"[OK] 書き出し完了: {dst.name}")

    if not args.no_gdrive and args.gdrive_parent:
        upload_to_gdrive(uploaded_targets, stem_prefix, args.gdrive_parent)


if __name__ == "__main__":
    main()

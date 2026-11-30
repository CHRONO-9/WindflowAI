#!/usr/bin/env python3
"""
AI が生成した曲調別シーン画像群と *_score.mp3 から、
楽譜やスペクトラムを含まないシネマティックなミュージックビデオ (*_score.mp4) を生成する。
"""

import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

DIFFICULTY_LABELS = {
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
        r"C:\Windows\Fonts\YuGothB.ttc",
        r"C:\Windows\Fonts\YuGothM.ttc",
        r"C:\Windows\Fonts\meiryo.ttc",
        r"C:\Windows\Fonts\msgothic.ttc",
    ):
        if Path(p).is_file():
            return p
    return None


def create_intro_overlay(out_path: Path, title: str, ensemble: str, level_label: str) -> Path:
    """動画冒頭用の透過PNGオーバーレイ（左上: タイトルと編成、右下: 難易度）を作成する"""
    W, H = 1920, 1080
    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    font_path = find_japanese_font()
    f_title = ImageFont.truetype(font_path, 34) if font_path else ImageFont.load_default()
    f_sub = ImageFont.truetype(font_path, 22) if font_path else ImageFont.load_default()
    f_diff = ImageFont.truetype(font_path, 26) if font_path else ImageFont.load_default()

    # 左上：タイトルと編成
    if title or ensemble:
        t_bbox = draw.textbbox((0, 0), title, font=f_title) if title else (0, 0, 0, 0)
        s_bbox = draw.textbbox((0, 0), ensemble, font=f_sub) if ensemble else (0, 0, 0, 0)
        t_w = t_bbox[2] - t_bbox[0]
        t_h = t_bbox[3] - t_bbox[1]
        s_w = s_bbox[2] - s_bbox[0]
        s_h = s_bbox[3] - s_bbox[1]
        pad_x, pad_y = 26, 18
        gap = 10 if (title and ensemble) else 0
        box_w = max(t_w, s_w) + pad_x * 2
        box_h = t_h + s_h + gap + pad_y * 2
        draw.rounded_rectangle([56, 48, 56 + box_w, 48 + box_h], radius=16, fill=(13, 17, 23, 195), outline=(255, 255, 255, 45), width=2)
        cur_y = 48 + pad_y
        if title:
            draw.text((56 + pad_x, cur_y), title, fill=(255, 255, 255, 255), font=f_title)
            cur_y += t_h + gap
        if ensemble:
            draw.text((56 + pad_x, cur_y), ensemble, fill=(125, 211, 252, 255), font=f_sub)

    # 右下：難易度
    if level_label:
        d_bbox = draw.textbbox((0, 0), level_label, font=f_diff)
        d_w = d_bbox[2] - d_bbox[0]
        d_h = d_bbox[3] - d_bbox[1]
        pad_x, pad_y = 24, 14
        box_w = d_w + pad_x * 2
        box_h = d_h + pad_y * 2
        x1 = W - 56 - box_w
        y1 = H - 48 - box_h
        draw.rounded_rectangle([x1, y1, W - 56, H - 48], radius=14, fill=(13, 17, 23, 195), outline=(255, 255, 255, 45), width=2)
        draw.text((x1 + pad_x, y1 + pad_y - 2), level_label, fill=(253, 224, 71, 255), font=f_diff)

    overlay.save(out_path, "PNG")
    return out_path


def find_ffmpeg() -> str:
    sys_ff = shutil.which("ffmpeg")
    if sys_ff:
        return sys_ff
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception as e:
        raise RuntimeError(f"ffmpeg が見つかりません: {e}")


def get_audio_duration(ffmpeg_exe: str, audio_path: Path) -> float:
    proc = subprocess.run(
        [ffmpeg_exe, "-i", str(audio_path)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    m = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", proc.stderr or "")
    if not m:
        return 60.0
    h, mn, s = int(m.group(1)), int(m.group(2)), float(m.group(3))
    return max(1.0, h * 3600 + mn * 60 + s)


def prepare_hd_scenes(scene_paths: list[Path], tmp_dir: Path) -> list[Path]:
    """画像を 1920x1080 (16:9) に綺麗にトリミング・リサイズして保存する"""
    out: list[Path] = []
    for idx, src in enumerate(scene_paths):
        with Image.open(src) as im:
            rgb = im.convert("RGB")
            fitted = ImageOps.fit(rgb, (1920, 1080), method=Image.Resampling.LANCZOS)
            dst = tmp_dir / f"scene_{idx:03d}.png"
            fitted.save(dst, "PNG")
            out.append(dst)
    return out


def make_cinematic_video(
    mp3_path: Path,
    scene_paths: list[Path],
    out_mp4: Path,
    title: str = "",
    ensemble: str = "",
    level_label: str = "",
) -> Path:
    if not scene_paths:
        raise ValueError("シーン画像が1枚も指定されていません。")

    ffmpeg_exe = find_ffmpeg()
    duration = get_audio_duration(ffmpeg_exe, mp3_path)

    with tempfile.TemporaryDirectory(prefix="windflow_ai_mv_") as tmp:
        tmp_dir = Path(tmp)
        hd_scenes = prepare_hd_scenes(scene_paths, tmp_dir)
        n = len(hd_scenes)
        fade_sec = 1.2 if n > 1 and duration > n * 3 else 0.0
        seg_dur = (duration + fade_sec * (n - 1)) / n

        has_overlay = bool(title or ensemble or level_label)
        overlay_path = create_intro_overlay(tmp_dir / "intro_overlay.png", title, ensemble, level_label) if has_overlay else None

        cmd = [ffmpeg_exe, "-y"]
        for s in hd_scenes:
            cmd.extend(["-loop", "1", "-t", f"{seg_dur:.3f}", "-i", str(s)])
        cmd.extend(["-i", str(mp3_path)])
        if overlay_path:
            cmd.extend(["-loop", "1", "-t", "7.0", "-i", str(overlay_path)])

        # 各シーンにゆっくりズーム (Ken Burns) を適用
        fps = 30
        filter_parts = []
        for i in range(n):
            frames_cnt = max(30, int(seg_dur * fps) + 2)
            # 偶数シーンはズームイン、奇数シーンはズームアウトで単調さを防ぐ
            if i % 2 == 0:
                z_expr = "min(zoom+0.0006,1.12)"
            else:
                z_expr = "if(lte(zoom,1.0),1.12,max(1.0,zoom-0.0006))"
            filter_parts.append(
                f"[{i}:v]scale=2560:1440,zoompan=z='{z_expr}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':"
                f"d={frames_cnt}:s=1920x1080:fps={fps},format=yuv420p[v{i}]"
            )

        if n == 1:
            last_v = "v0"
        else:
            prev = "v0"
            for i in range(1, n):
                offset = max(0.5, i * (seg_dur - fade_sec))
                out_lbl = f"xf{i}"
                filter_parts.append(
                    f"[{prev}][v{i}]xfade=transition=fade:duration={fade_sec:.2f}:offset={offset:.3f}[{out_lbl}]"
                )
                prev = out_lbl
            last_v = prev

        if overlay_path:
            ov_idx = n + 1
            filter_parts.append(
                f"[{ov_idx}:v]format=rgba,fade=t=out:st=5.5:d=1.0:alpha=1[ov_fade];"
                f"[{last_v}][ov_fade]overlay=0:0:enable='lte(t,6.6)'[outv]"
            )
            last_v = "outv"

        audio_idx = n
        filter_complex = ";".join(filter_parts)

        cmd.extend([
            "-filter_complex", filter_complex,
            "-map", f"[{last_v}]",
            "-map", f"{audio_idx}:a",
            "-c:v", "libx264",
            "-preset", "fast",
            "-crf", "21",
            "-pix_fmt", "yuv420p",
            "-c:a", "aac",
            "-b:a", "192k",
            "-shortest",
            str(out_mp4),
        ])

        proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=300)
        if proc.returncode != 0 or not out_mp4.exists():
            detail = (proc.stderr or proc.stdout or "").strip()[-500:]
            raise RuntimeError(f"MP4 書き出し失敗: {detail}")

    return out_mp4


def main() -> None:
    parser = argparse.ArgumentParser(description="Create a cinematic AI-illustrated music video (MP4).")
    parser.add_argument("mp3_path", type=Path, help="Path to *_score.mp3")
    parser.add_argument("--scenes-dir", type=Path, required=True, help="Directory containing scene_*.png images")
    parser.add_argument("--out", type=Path, default=None, help="Output MP4 path (optional)")
    parser.add_argument("--title", default="", help="Song title (optional, auto-read from MusicXML)")
    parser.add_argument("--ensemble", default="", help="Ensemble name (optional, auto-read from meta.json)")
    parser.add_argument("--level", default="", help="Difficulty level star1..star5 (optional, auto-read from meta.json)")
    parser.add_argument("--gdrive", action="store_true", help="Upload generated MP4 to Google Drive song folder")
    args = parser.parse_args()

    mp3_path = args.mp3_path.resolve()
    if not mp3_path.exists():
        print(f"[ERROR] MP3 not found: {mp3_path}", file=sys.stderr)
        sys.exit(2)

    scenes_dir = args.scenes_dir.resolve()
    scene_paths = sorted(
        list(scenes_dir.glob("*.png")) + list(scenes_dir.glob("*.jpg")) + list(scenes_dir.glob("*.jpeg")) + list(scenes_dir.glob("*.webp"))
    )
    if not scene_paths:
        print(f"[ERROR] No scene images found in: {scenes_dir}", file=sys.stderr)
        sys.exit(3)

    title = args.title.strip()
    ensemble = args.ensemble.strip()
    level = args.level.strip()

    stem_base = mp3_path.name[:-len("_score.mp3")] if mp3_path.name.endswith("_score.mp3") else mp3_path.stem
    meta_path = mp3_path.parent / f"{stem_base}_meta.json"
    if meta_path.exists():
        try:
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
            if not ensemble:
                ensemble = str(meta.get("ensemble", "")).strip()
            if not level:
                level = str(meta.get("level", "")).strip()
        except Exception:
            pass

    if not title:
        xml_path = mp3_path.with_suffix(".musicxml")
        if xml_path.exists():
            try:
                wt = ET.parse(xml_path).getroot().findtext(".//work/work-title")
                if wt and wt.strip():
                    title = wt.strip()
            except Exception:
                pass
    if not title:
        title = stem_base.replace("_", " ")

    level_label = DIFFICULTY_LABELS.get(level, "")
    out_mp4 = args.out.resolve() if args.out else mp3_path.with_suffix(".mp4")
    make_cinematic_video(mp3_path, scene_paths, out_mp4, title=title, ensemble=ensemble, level_label=level_label)
    print(f"[OK] シネマティックMV生成完了: {out_mp4}")

    if args.gdrive:
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        from render_ensemble import DEFAULT_GDRIVE_PARENT, upload_to_gdrive
        upload_to_gdrive([out_mp4], stem_base, DEFAULT_GDRIVE_PARENT)


if __name__ == "__main__":
    main()

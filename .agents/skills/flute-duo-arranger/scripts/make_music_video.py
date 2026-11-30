#!/usr/bin/env python3
"""
生成された *_score.mp3 と *_score.pdf から、
曲調に合わせたカラー・ヘッダー・動く再生プログレスバー・音声波形/スペクトラム付きの
Full HD ミュージックビデオ (*_score.mp4) を生成する。
"""

import argparse
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
import pymupdf

# 曲調ごとのカラーテーマ: (背景上, 背景下, アクセントHex, 波形色1, 波形色2, バッジラベル)
STYLE_THEMES = {
    "ジャズ": ((24, 16, 12), (42, 26, 16), "0xf59e0b", "0xfbbf24", "0xf97316", "JAZZ & SWING"),
    "バラード": ((13, 18, 34), (24, 34, 58), "0x818cf8", "0x93c5fd", "0xc4b5fd", "BALLAD"),
    "印象派": ((16, 20, 38), (34, 28, 56), "0xa78bfa", "0xc4b5fd", "0x67e8f9", "IMPRESSIONIST"),
    "ボサノバ": ((10, 28, 30), (16, 52, 50), "0x2dd4bf", "0x34d399", "0xfbbf24", "BOSSA NOVA"),
    "ポップス": ((16, 24, 44), (30, 48, 86), "0x38bdf8", "0x60a5fa", "0xf472b6", "BRIGHT POPS"),
    "シネマティック": ((18, 14, 28), (38, 22, 46), "0xeab308", "0xfde047", "0xf43f5e", "CINEMATIC"),
    "バロック": ((22, 18, 14), (44, 34, 24), "0xd97706", "0xfcd34d", "0xfbbf24", "BAROQUE"),
    "ケルト": ((10, 26, 20), (20, 48, 36), "0x34d399", "0x6ee7b7", "0x38bdf8", "CELTIC"),
    "和風": ((24, 16, 22), (46, 24, 34), "0xf472b6", "0xfbcfe8", "0xfbbf24", "WA-MODERN"),
    "カフェ": ((26, 20, 16), (48, 36, 26), "0xfb923c", "0xfdba74", "0xfef08a", "CAFE WALTZ"),
    "ラグタイム": ((18, 22, 36), (34, 42, 68), "0xf43f5e", "0xfb7185", "0x38bdf8", "RAGTIME"),
}
DEFAULT_THEME = ((13, 17, 23), (22, 32, 48), "0x4ea1ff", "0x4ea1ff", "0x38bdf8", "CHAMBER FLUTE")


def pick_theme(style: str):
    for key, theme in STYLE_THEMES.items():
        if key in style:
            return theme
    return DEFAULT_THEME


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


def make_gradient_bg(w: int, h: int, top_rgb: tuple[int, int, int], bot_rgb: tuple[int, int, int]) -> Image.Image:
    base = Image.new("RGB", (w, h))
    draw = ImageDraw.Draw(base)
    for y in range(h):
        t = y / max(1, h - 1)
        r = int(top_rgb[0] + (bot_rgb[0] - top_rgb[0]) * t)
        g = int(top_rgb[1] + (bot_rgb[1] - top_rgb[1]) * t)
        b = int(top_rgb[2] + (bot_rgb[2] - top_rgb[2]) * t)
        draw.line([(0, y), (w, y)], fill=(r, g, b))
    return base


def render_score_frames(
    pdf_path: Path | None,
    out_dir: Path,
    title: str,
    style: str,
) -> tuple[list[Path], tuple]:
    """PDF各ページを曲調に合わせた1920x1080ステージ上に配置したPNGを生成する"""
    W, H = 1920, 1080
    TOP_HEADER_H = 66
    BOTTOM_WAVE_H = 165
    MARGIN_X = 76
    avail_w = W - MARGIN_X * 2
    avail_h = H - TOP_HEADER_H - BOTTOM_WAVE_H - 24

    theme = pick_theme(style)
    top_rgb, bot_rgb, accent_hex, _, _, badge_label = theme
    accent_rgb = tuple(int(accent_hex[i : i + 2], 16) for i in (2, 4, 6))

    font_path = find_japanese_font()
    font_title = ImageFont.truetype(font_path, 26) if font_path else ImageFont.load_default()
    font_badge = ImageFont.truetype(font_path, 16) if font_path else ImageFont.load_default()

    bg_template = make_gradient_bg(W, H, top_rgb, bot_rgb)
    frames: list[Path] = []

    def decorate_canvas(canvas: Image.Image, page_label: str) -> None:
        draw = ImageDraw.Draw(canvas)
        # 上部ヘッダーバー
        draw.text((80, 20), title, fill=(240, 244, 250), font=font_title)
        badge_text = f"{badge_label}  |  {page_label}"
        draw.rounded_rectangle([W - 380, 16, W - 76, 52], radius=18, fill=(25, 32, 44), outline=accent_rgb, width=2)
        draw.text((W - 360, 24), badge_text, fill=accent_rgb, font=font_badge)

        # 下部ビジュアライザー枠
        draw.rounded_rectangle(
            [80, H - BOTTOM_WAVE_H + 6, W - 80, H - 18],
            radius=14,
            fill=(14, 18, 26),
            outline=accent_rgb,
            width=2,
        )
        # 再生プログレスバーの背景トラック
        draw.rounded_rectangle(
            [110, H - 38, W - 110, H - 30],
            radius=4,
            fill=(38, 46, 62),
        )

    if pdf_path and pdf_path.exists():
        doc = pymupdf.open(pdf_path)
        total_pages = len(doc)
        try:
            for idx, page in enumerate(doc):
                canvas = bg_template.copy()
                decorate_canvas(canvas, f"Page {idx + 1}/{total_pages}")
                draw = ImageDraw.Draw(canvas)

                zoom = min(avail_w / page.rect.width, avail_h / page.rect.height)
                mat = pymupdf.Matrix(zoom, zoom)
                pix = page.get_pixmap(matrix=mat, alpha=False)
                score_img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)

                x = (W - pix.width) // 2
                y = TOP_HEADER_H + 8 + (avail_h - pix.height) // 2
                draw.rounded_rectangle([x - 6, y - 6, x + pix.width + 6, y + pix.height + 6], radius=8, fill=(248, 250, 252))
                canvas.paste(score_img, (x, y))

                frame_path = out_dir / f"frame_{idx:03d}.png"
                canvas.save(frame_path, "PNG")
                frames.append(frame_path)
        finally:
            doc.close()

    if not frames:
        canvas = bg_template.copy()
        decorate_canvas(canvas, "Audio")
        frame_path = out_dir / "frame_000.png"
        canvas.save(frame_path, "PNG")
        frames.append(frame_path)

    return frames, theme


def make_video(mp3_path: Path, pdf_path: Path | None, out_mp4: Path, style: str, title: str) -> Path:
    ffmpeg_exe = find_ffmpeg()
    duration = get_audio_duration(ffmpeg_exe, mp3_path)

    with tempfile.TemporaryDirectory(prefix="windflow_mv_") as tmp:
        tmp_dir = Path(tmp)
        frames, theme = render_score_frames(pdf_path, tmp_dir, title, style)
        _, _, accent_hex, wave1, wave2, _ = theme
        per_page = duration / len(frames)

        concat_file = tmp_dir / "slides.txt"
        lines = []
        for f in frames:
            lines.append(f"file '{f.as_posix()}'")
            lines.append(f"duration {per_page:.3f}")
        lines.append(f"file '{frames[-1].as_posix()}'")
        concat_file.write_text("\n".join(lines), encoding="utf-8")

        # [0:v] を確実に 30fps 化してから波形・スペクトラムを合成する
        filter_complex = (
            f"[0:v]fps=30,format=yuv420p[bg];"
            f"[1:a]asplit=2[a1][a2];"
            f"[a1]showwaves=s=1180x114:mode=cline:rate=30:colors={wave1}|{wave2}[waves];"
            f"[a2]showfreqs=s=480x114:mode=bar:fscale=log:colors={wave2}|{wave1}[freqs];"
            f"[bg][freqs]overlay=110:H-148:shortest=1[v1];"
            f"[v1][waves]overlay=620:H-148:shortest=1[v]"
        )

        cmd = [
            ffmpeg_exe,
            "-y",
            "-f", "concat",
            "-safe", "0",
            "-i", str(concat_file),
            "-i", str(mp3_path),
            "-filter_complex", filter_complex,
            "-map", "[v]",
            "-map", "1:a",
            "-c:v", "libx264",
            "-preset", "fast",
            "-crf", "22",
            "-pix_fmt", "yuv420p",
            "-r", "30",
            "-c:a", "aac",
            "-b:a", "192k",
            "-shortest",
            str(out_mp4),
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=300)
        if proc.returncode != 0 or not out_mp4.exists():
            detail = (proc.stderr or proc.stdout or "").strip()[-500:]
            raise RuntimeError(f"MP4 書き出し失敗: {detail}")

    return out_mp4


def main() -> None:
    parser = argparse.ArgumentParser(description="Create a mood-styled interactive music video (MP4).")
    parser.add_argument("mp3_path", type=Path, help="Path to *_score.mp3")
    parser.add_argument("--pdf", type=Path, default=None, help="Path to *_score.pdf (optional)")
    parser.add_argument("--out", type=Path, default=None, help="Output MP4 path (optional)")
    parser.add_argument("--style", default="クラシック・室内楽風", help="Arrangement mood/style")
    parser.add_argument("--title", default="", help="Display title")
    args = parser.parse_args()

    mp3_path = args.mp3_path.resolve()
    if not mp3_path.exists():
        print(f"[ERROR] MP3 not found: {mp3_path}", file=sys.stderr)
        sys.exit(2)

    pdf_path = args.pdf.resolve() if args.pdf else mp3_path.with_suffix(".pdf")
    if not pdf_path.exists():
        pdf_path = None

    out_mp4 = args.out.resolve() if args.out else mp3_path.with_suffix(".mp4")
    title = args.title
    if not title:
        xml_path = mp3_path.with_suffix(".musicxml")
        if xml_path.exists():
            try:
                import xml.etree.ElementTree as ET
                wt = ET.parse(xml_path).getroot().findtext(".//work/work-title")
                if wt and wt.strip():
                    title = wt.strip()
            except Exception:
                pass
    if not title:
        title = mp3_path.stem.replace("_score", "").replace("_", " ")
    make_video(mp3_path, pdf_path, out_mp4, args.style, title)
    print(f"[OK] ミュージックビデオ生成完了: {out_mp4}")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""
生成された *_score.mp3 と *_score.pdf から、
楽譜表示＋リアルタイム音声波形付きの Full HD ミュージックビデオ (*_score.mp4) を生成する。
"""

import argparse
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw
import pymupdf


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


def render_score_frames(pdf_path: Path | None, out_dir: Path) -> list[Path]:
    """PDF各ページを 1920x1080 のダークステージ背景上に綺麗に配置したPNGを生成する"""
    W, H = 1920, 1080
    BOTTOM_WAVE_H = 150
    MARGIN_X = 80
    MARGIN_Y = 36
    avail_w = W - MARGIN_X * 2
    avail_h = H - BOTTOM_WAVE_H - MARGIN_Y * 2

    frames: list[Path] = []
    if pdf_path and pdf_path.exists():
        doc = pymupdf.open(pdf_path)
        try:
            for idx, page in enumerate(doc):
                canvas = Image.new("RGB", (W, H), (13, 17, 23))
                draw = ImageDraw.Draw(canvas)
                # 下部波形エリアの薄い枠
                draw.rounded_rectangle(
                    [110, H - BOTTOM_WAVE_H + 10, W - 110, H - 20],
                    radius=14,
                    fill=(22, 27, 34),
                    outline=(42, 51, 66),
                    width=2,
                )

                zoom = min(avail_w / page.rect.width, avail_h / page.rect.height)
                mat = pymupdf.Matrix(zoom, zoom)
                pix = page.get_pixmap(matrix=mat, alpha=False)
                score_img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)

                x = (W - pix.width) // 2
                y = MARGIN_Y + (avail_h - pix.height) // 2
                # 角丸風の枠線
                draw.rectangle([x - 4, y - 4, x + pix.width + 4, y + pix.height + 4], fill=(245, 247, 250))
                canvas.paste(score_img, (x, y))

                frame_path = out_dir / f"frame_{idx:03d}.png"
                canvas.save(frame_path, "PNG")
                frames.append(frame_path)
        finally:
            doc.close()

    if not frames:
        canvas = Image.new("RGB", (W, H), (13, 17, 23))
        frame_path = out_dir / "frame_000.png"
        canvas.save(frame_path, "PNG")
        frames.append(frame_path)

    return frames


def make_video(mp3_path: Path, pdf_path: Path | None, out_mp4: Path) -> Path:
    ffmpeg_exe = find_ffmpeg()
    duration = get_audio_duration(ffmpeg_exe, mp3_path)

    with tempfile.TemporaryDirectory(prefix="windflow_mv_") as tmp:
        tmp_dir = Path(tmp)
        frames = render_score_frames(pdf_path, tmp_dir)
        per_page = duration / len(frames)

        concat_file = tmp_dir / "slides.txt"
        lines = []
        for f in frames:
            lines.append(f"file '{f.as_posix()}'")
            lines.append(f"duration {per_page:.3f}")
        lines.append(f"file '{frames[-1].as_posix()}'")
        concat_file.write_text("\n".join(lines), encoding="utf-8")

        filter_complex = (
            "[1:a]showwaves=s=1660x104:mode=cline:rate=30:colors=0x4ea1ff|0x38bdf8[waves];"
            "[0:v][waves]overlay=130:H-132:shortest=1[v]"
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
    parser = argparse.ArgumentParser(description="Create a music video (MP4) from score MP3 and PDF.")
    parser.add_argument("mp3_path", type=Path, help="Path to *_score.mp3")
    parser.add_argument("--pdf", type=Path, default=None, help="Path to *_score.pdf (optional)")
    parser.add_argument("--out", type=Path, default=None, help="Output MP4 path (optional)")
    args = parser.parse_args()

    mp3_path = args.mp3_path.resolve()
    if not mp3_path.exists():
        print(f"[ERROR] MP3 not found: {mp3_path}", file=sys.stderr)
        sys.exit(2)

    pdf_path = args.pdf.resolve() if args.pdf else mp3_path.with_suffix(".pdf")
    if not pdf_path.exists():
        pdf_path = None

    out_mp4 = args.out.resolve() if args.out else mp3_path.with_suffix(".mp4")
    make_video(mp3_path, pdf_path, out_mp4)
    print(f"[OK] ミュージックビデオ生成完了: {out_mp4}")


if __name__ == "__main__":
    main()

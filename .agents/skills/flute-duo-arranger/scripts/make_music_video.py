#!/usr/bin/env python3
"""
AI が生成した曲調別シーン画像群と *_score.mp3 から、
楽譜やスペクトラムを含まないシネマティックなミュージックビデオ (*_score.mp4) を生成する。
"""

import argparse
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageOps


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


def make_cinematic_video(mp3_path: Path, scene_paths: list[Path], out_mp4: Path) -> Path:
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

        cmd = [ffmpeg_exe, "-y"]
        for s in hd_scenes:
            cmd.extend(["-loop", "1", "-t", f"{seg_dur:.3f}", "-i", str(s)])
        cmd.extend(["-i", str(mp3_path)])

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

    out_mp4 = args.out.resolve() if args.out else mp3_path.with_suffix(".mp4")
    make_cinematic_video(mp3_path, scene_paths, out_mp4)
    print(f"[OK] シネマティックMV生成完了: {out_mp4}")


if __name__ == "__main__":
    main()

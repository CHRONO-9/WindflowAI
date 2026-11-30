#!/usr/bin/env python3
"""
LilyPond ファイル内のフルート音域を簡易チェックするスクリプト。
絶対音高表記 (例: c', d'', f''') を前提に MIDI ノート番号へ変換し、
演奏レベルに応じた音域外ノートを検出する。
"""

import argparse
import re
import sys
from pathlib import Path

NOTE_SEMITONES = {
    "c": 0,
    "d": 2,
    "e": 4,
    "f": 5,
    "g": 7,
    "a": 9,
    "b": 11,
}

# LilyPond absolute pitch: c' == C4 == MIDI 60
NOTE_PATTERN = re.compile(
    r"(?<![a-zA-Z\\])([a-g])(is|es|isis|eses)?([',]*)"
)

LEVEL_RANGES = {
    "beginner": (62, 89, "D4 (d') 〜 F6 (f''')"),
    "advanced": (60, 96, "C4 (c') 〜 C7 (c'''')"),
}


def pitch_to_midi(step: str, accidental: str | None, octave_marks: str) -> int:
    # Base c (no marks) in LilyPond absolute mode is C3 (MIDI 48)
    midi = 48 + NOTE_SEMITONES[step]
    if accidental == "is":
        midi += 1
    elif accidental == "isis":
        midi += 2
    elif accidental == "es":
        midi -= 1
    elif accidental == "eses":
        midi -= 2

    for ch in octave_marks:
        if ch == "'":
            midi += 12
        elif ch == ",":
            midi -= 12
    return midi


def midi_to_name(midi: int) -> str:
    names = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]
    octave = (midi // 12) - 1
    return f"{names[midi % 12]}{octave}"


def strip_comments_and_headers(text: str) -> list[tuple[int, str]]:
    """コメントやヘッダ・歌詞・マークアップ文字列を簡易的に除外して行番号付きで返す"""
    lines = []
    in_block_comment = False
    for idx, raw_line in enumerate(text.splitlines(), start=1):
        line = raw_line
        if in_block_comment:
            end_pos = line.find("%}")
            if end_pos == -1:
                continue
            line = line[end_pos + 2 :]
            in_block_comment = False

        start_pos = line.find("%{")
        if start_pos != -1:
            line = line[:start_pos]
            in_block_comment = True

        # Remove single-line comments
        line = re.sub(r"%.*$", "", line)
        # Remove double-quoted strings (titles, tempo text, etc.)
        line = re.sub(r'"[^"]*"', "", line)
        # Skip common non-note directives
        if any(k in line for k in ("\\version", "\\key", "\\clef", "\\time", "\\tempo", "\\fixed", "\\relative")):
            continue
        lines.append((idx, line))
    return lines


def check_file(path: Path, level: str) -> int:
    min_midi, max_midi, range_label = LEVEL_RANGES[level]
    text = path.read_text(encoding="utf-8")

    if "\\relative" in text:
        print(
            "[INFO] \\relative 構文が検出されました。正確な音域チェックには絶対音高または \\fixed の使用を推奨します。"
        )

    warnings: list[str] = []
    for line_no, line in strip_comments_and_headers(text):
        for match in NOTE_PATTERN.finditer(line):
            step, accidental, marks = match.groups()
            # Skip isolated duration/variable letters that are unlikely pitches if followed by '='
            after = line[match.end() : match.end() + 2]
            if after.startswith("=") or after.strip().startswith("="):
                continue
            midi = pitch_to_midi(step, accidental, marks)
            if midi < min_midi or midi > max_midi:
                warnings.append(
                    f"  L{line_no}: {match.group(0)} ({midi_to_name(midi)}) -> 推奨範囲外 ({range_label})"
                )

    if warnings:
        print(f"[WARN] {path.name}: {len(warnings)} 件の音域外ノートを検出しました（レベル: {level}）")
        for w in warnings[:20]:
            print(w)
        if len(warnings) > 20:
            print(f"  ... 他 {len(warnings) - 20} 件")
        return 1

    print(f"[OK] {path.name}: すべてのノートが推奨音域内です（レベル: {level}: {range_label}）")
    return 0


def main() -> None:
    parser = argparse.ArgumentParser(description="Validate flute pitch ranges in a LilyPond file.")
    parser.add_argument("file", type=Path, help="Path to .ly file")
    parser.add_argument(
        "--level",
        choices=list(LEVEL_RANGES.keys()),
        default="beginner",
        help="Flute playing level (default: beginner)",
    )
    args = parser.parse_args()

    if not args.file.exists():
        print(f"[ERROR] File not found: {args.file}", file=sys.stderr)
        sys.exit(2)

    sys.exit(check_file(args.file, args.level))


if __name__ == "__main__":
    main()

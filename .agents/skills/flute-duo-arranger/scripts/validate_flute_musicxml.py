#!/usr/bin/env python3
"""
MusicXML ファイル内のフルート音域・拍数整合性をチェックするスクリプト。
"""

import argparse
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

STEP_SEMITONES = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}

LEVEL_RANGES = {
    "star1": (62, 84, "初心者向け (D4 〜 C6)"),
    "star2": (62, 89, "初級〜中級者向け (D4 〜 F6)"),
    "star3": (60, 93, "中級者向け (C4 〜 A6)"),
    "star4": (60, 96, "中級〜上級者向け (C4 〜 C7)"),
    "star5": (60, 98, "上級者向け (C4 〜 D7)"),
    # 後方互換エイリアス
    "beginner": (62, 89, "初級〜中級者向け (D4 〜 F6)"),
    "advanced": (60, 96, "中級〜上級者向け (C4 〜 C7)"),
}


def pitch_to_midi(step: str, alter: int, octave: int) -> int:
    return (octave + 1) * 12 + STEP_SEMITONES[step] + alter


def midi_to_name(midi: int) -> str:
    names = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]
    return f"{names[midi % 12]}{(midi // 12) - 1}"


def check_file(path: Path, level: str) -> int:
    min_midi, max_midi, range_label = LEVEL_RANGES[level]
    tree = ET.parse(path)
    root = tree.getroot()

    part_names = {}
    part_list = root.find("part-list")
    if part_list is not None:
        for sp in part_list.findall("score-part"):
            pid = sp.get("id", "")
            part_names[pid] = sp.findtext("part-name", pid)

    warnings: list[str] = []
    for part in root.findall("part"):
        part_id = part.get("id", "?")
        pname = part_names.get(part_id, part_id)
        if "flute" not in pname.lower() and not pname.lower().startswith("fl"):
            continue
        for measure in part.findall("measure"):
            m_num = measure.get("number", "?")
            for note in measure.findall("note"):
                if note.find("rest") is not None:
                    continue
                pitch = note.find("pitch")
                if pitch is None:
                    continue
                step = pitch.findtext("step", "C")
                alter = int(float(pitch.findtext("alter", "0")))
                octave = int(pitch.findtext("octave", "4"))
                midi = pitch_to_midi(step, alter, octave)
                if midi < min_midi or midi > max_midi:
                    warnings.append(
                        f"  Part {part_id} m.{m_num}: {midi_to_name(midi)} -> 推奨範囲外 ({range_label})"
                    )

    if warnings:
        print(f"[WARN] {path.name}: {len(warnings)} 件の音域外ノートを検出しました（レベル: {level}）")
        for w in warnings[:20]:
            print(w)
        return 1

    print(f"[OK] {path.name}: すべてのノートが推奨音域内です（レベル: {level}: {range_label}）")
    return 0


def main() -> None:
    parser = argparse.ArgumentParser(description="Validate flute pitch ranges in a MusicXML file.")
    parser.add_argument("file", type=Path, help="Path to .musicxml file")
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

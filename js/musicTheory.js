/**
 * 音楽理論ユーティリティ
 * 音名変換、コード解析、音域クランプ、コード推定など
 */

const NOTE_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const NOTE_NAMES_FLAT  = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

const PITCH_CLASS_MAP = {
  'C': 0, 'B#': 0,
  'C#': 1, 'Db': 1,
  'D': 2,
  'D#': 3, 'Eb': 3,
  'E': 4, 'Fb': 4,
  'F': 5, 'E#': 5,
  'F#': 6, 'Gb': 6,
  'G': 7,
  'G#': 8, 'Ab': 8,
  'A': 9,
  'A#': 10, 'Bb': 10,
  'B': 11, 'Cb': 11
};

export function midiToNoteName(midi, preferFlat = true) {
  const pc = ((midi % 12) + 12) % 12;
  const oct = Math.floor(midi / 12) - 1;
  const names = preferFlat ? NOTE_NAMES_FLAT : NOTE_NAMES_SHARP;
  return `${names[pc]}${oct}`;
}

export function noteNameToMidi(name) {
  if (!name || typeof name !== 'string') return null;
  const trimmed = name.trim().replace(/♯/g, '#').replace(/♭/g, 'b');
  if (trimmed === 'R' || trimmed === '-' || trimmed.toLowerCase() === 'rest') return null;
  const m = trimmed.match(/^([A-Ga-g])([#b]?)(-?\d)$/);
  if (!m) return null;
  const letter = m[1].toUpperCase();
  const accidental = m[2] || '';
  const octave = parseInt(m[3], 10);
  const pc = PITCH_CLASS_MAP[letter + accidental];
  if (pc === undefined) return null;
  return (octave + 1) * 12 + pc;
}

export function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * コードシンボル（例: "Cmaj7", "Dm7", "G7", "F#m7b5", "C/E"）を解析
 * 返り値: { rootPc, bassPc, intervals, quality, symbol }
 */
export function parseChordSymbol(symbol) {
  if (!symbol || typeof symbol !== 'string') {
    return { rootPc: 0, bassPc: 0, intervals: [0, 4, 7], quality: 'maj', symbol: 'C' };
  }
  const clean = symbol.trim();
  const m = clean.match(/^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/);
  if (!m) {
    return { rootPc: 0, bassPc: 0, intervals: [0, 4, 7], quality: 'maj', symbol: clean };
  }

  const rootStr = m[1];
  const qualStr = (m[2] || '').trim();
  const bassStr = m[3] || null;

  const rootPc = PITCH_CLASS_MAP[rootStr] ?? 0;
  const bassPc = bassStr ? (PITCH_CLASS_MAP[bassStr] ?? rootPc) : rootPc;

  let intervals = [0, 4, 7];
  let quality = 'maj';

  if (/^(m7b5|ø|min7b5)/i.test(qualStr)) {
    intervals = [0, 3, 6, 10];
    quality = 'm7b5';
  } else if (/^(dim7|o7)/i.test(qualStr)) {
    intervals = [0, 3, 6, 9];
    quality = 'dim7';
  } else if (/^(dim|o)/i.test(qualStr)) {
    intervals = [0, 3, 6];
    quality = 'dim';
  } else if (/^(maj9|M9|Δ9)/.test(qualStr)) {
    intervals = [0, 4, 7, 11, 14];
    quality = 'maj9';
  } else if (/^(maj7|M7|Δ7|Δ)/.test(qualStr)) {
    intervals = [0, 4, 7, 11];
    quality = 'maj7';
  } else if (/^(m9|min9|-9)/.test(qualStr)) {
    intervals = [0, 3, 7, 10, 14];
    quality = 'min9';
  } else if (/^(m7|min7|-7)/.test(qualStr)) {
    intervals = [0, 3, 7, 10];
    quality = 'min7';
  } else if (/^(m6|min6|-6)/.test(qualStr)) {
    intervals = [0, 3, 7, 9];
    quality = 'min6';
  } else if (/^(m|min|-)(?!aj)/.test(qualStr)) {
    intervals = [0, 3, 7];
    quality = 'min';
  } else if (/^(9|13)/.test(qualStr)) {
    intervals = [0, 4, 7, 10, 14];
    quality = 'dom9';
  } else if (/^(7sus4)/.test(qualStr)) {
    intervals = [0, 5, 7, 10];
    quality = '7sus4';
  } else if (/^(sus4)/.test(qualStr)) {
    intervals = [0, 5, 7];
    quality = 'sus4';
  } else if (/^(sus2)/.test(qualStr)) {
    intervals = [0, 2, 7];
    quality = 'sus2';
  } else if (/^(aug|\+)/.test(qualStr)) {
    intervals = [0, 4, 8];
    quality = 'aug';
  } else if (/^(7)/.test(qualStr)) {
    intervals = [0, 4, 7, 10];
    quality = 'dom7';
  } else if (/^(6)/.test(qualStr)) {
    intervals = [0, 4, 7, 9];
    quality = 'maj6';
  } else if (/^(add9)/.test(qualStr)) {
    intervals = [0, 4, 7, 14];
    quality = 'add9';
  }

  return { rootPc, bassPc, intervals, quality, symbol: clean };
}

/**
 * 指定した音域 [minMidi, maxMidi] に収まるようにオクターブ調整する
 */
export function clampToRange(midi, minMidi, maxMidi) {
  let m = midi;
  while (m < minMidi) m += 12;
  while (m > maxMidi) m -= 12;
  if (m < minMidi) m = minMidi;
  if (m > maxMidi) m = maxMidi;
  return m;
}

/**
 * ターゲット音に最も近い指定ピッチクラスのMIDIノートを返す
 */
export function nearestPitchClass(targetMidi, pc, minMidi, maxMidi) {
  let best = null;
  let bestDist = Infinity;
  for (let oct = 0; oct <= 9; oct++) {
    const candidate = oct * 12 + pc;
    if (candidate >= minMidi && candidate <= maxMidi) {
      const dist = Math.abs(candidate - targetMidi);
      if (dist < bestDist) {
        bestDist = dist;
        best = candidate;
      }
    }
  }
  return best ?? clampToRange(targetMidi, minMidi, maxMidi);
}

/**
 * ピッチクラスの集合から最も近いコード名を簡易推定する（ピアノ譜→リードシート変換用）
 */
export function detectChordFromPitchClasses(pcs) {
  if (!pcs || pcs.length === 0) return 'C';
  const unique = [...new Set(pcs.map(p => ((p % 12) + 12) % 12))];
  const templates = [
    { suffix: 'maj7', intervals: [0, 4, 7, 11] },
    { suffix: 'm7',   intervals: [0, 3, 7, 10] },
    { suffix: '7',    intervals: [0, 4, 7, 10] },
    { suffix: 'm7b5', intervals: [0, 3, 6, 10] },
    { suffix: '',     intervals: [0, 4, 7] },
    { suffix: 'm',    intervals: [0, 3, 7] },
    { suffix: 'dim',  intervals: [0, 3, 6] }
  ];

  let bestScore = -1;
  let bestChord = NOTE_NAMES_FLAT[unique[0]];

  for (let root = 0; root < 12; root++) {
    for (const tpl of templates) {
      const tplSet = tpl.intervals.map(iv => (root + iv) % 12);
      let match = 0;
      for (const pc of unique) {
        if (tplSet.includes(pc)) match++;
      }
      const coverage = match / tplSet.length;
      const precision = match / unique.length;
      const score = coverage * 0.6 + precision * 0.4 + (unique.includes(root) ? 0.2 : 0);
      if (score > bestScore) {
        bestScore = score;
        bestChord = `${NOTE_NAMES_FLAT[root]}${tpl.suffix}`;
      }
    }
  }
  return bestChord;
}

/**
 * MusicXML用のステップ・アルター・オクターブに変換
 */
export function midiToXmlPitch(midi, preferFlat = true) {
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  const sharpTable = [
    { step: 'C', alter: 0 }, { step: 'C', alter: 1 }, { step: 'D', alter: 0 },
    { step: 'D', alter: 1 }, { step: 'E', alter: 0 }, { step: 'F', alter: 0 },
    { step: 'F', alter: 1 }, { step: 'G', alter: 0 }, { step: 'G', alter: 1 },
    { step: 'A', alter: 0 }, { step: 'A', alter: 1 }, { step: 'B', alter: 0 }
  ];
  const flatTable = [
    { step: 'C', alter: 0 }, { step: 'D', alter: -1 }, { step: 'D', alter: 0 },
    { step: 'E', alter: -1 }, { step: 'E', alter: 0 }, { step: 'F', alter: 0 },
    { step: 'G', alter: -1 }, { step: 'G', alter: 0 }, { step: 'A', alter: -1 },
    { step: 'A', alter: 0 }, { step: 'B', alter: -1 }, { step: 'B', alter: 0 }
  ];
  const entry = (preferFlat ? flatTable : sharpTable)[pc];
  return { step: entry.step, alter: entry.alter, octave };
}

/**
 * 管楽器データベース & プリセット編成
 * range: [minMidi, maxMidi] (実音)
 * transpose: 移調量 (半音数: 書かれた音 - 実音。例: Bb楽器は実音CをDで書くので +2)
 */
export const INSTRUMENTS = {
  flute: {
    id: 'flute',
    name: 'フルート',
    shortName: 'Fl.',
    family: 'woodwind',
    clef: 'treble',
    transpose: 0,
    keyLabel: 'C',
    range: { beginner: [62, 84], intermediate: [60, 91], advanced: [60, 96] },
    defaultRole: 'melody',
    color: '#38bdf8',
    gmProgram: 73,
    synth: { wave: 'sine', harmonics: [1, 0.3, 0.1], attack: 0.05, decay: 0.1, sustain: 0.85, release: 0.12, filterFreq: 3200, vibratoRate: 5.5, vibratoDepth: 4 }
  },
  oboe: {
    id: 'oboe',
    name: 'オーボエ',
    shortName: 'Ob.',
    family: 'woodwind',
    clef: 'treble',
    transpose: 0,
    keyLabel: 'C',
    range: { beginner: [60, 79], intermediate: [58, 84], advanced: [58, 89] },
    defaultRole: 'counter',
    color: '#2dd4bf',
    gmProgram: 68,
    synth: { wave: 'sawtooth', harmonics: [1, 0.8, 0.5], attack: 0.04, decay: 0.1, sustain: 0.8, release: 0.1, filterFreq: 2100, vibratoRate: 5.0, vibratoDepth: 3 }
  },
  clarinet: {
    id: 'clarinet',
    name: 'B♭クラリネット',
    shortName: 'Cl.',
    family: 'woodwind',
    clef: 'treble',
    transpose: 2,
    keyLabel: 'B♭',
    range: { beginner: [53, 77], intermediate: [50, 84], advanced: [50, 91] },
    defaultRole: 'harmony',
    color: '#818cf8',
    gmProgram: 71,
    synth: { wave: 'square', harmonics: [1, 0.1, 0.5], attack: 0.03, decay: 0.08, sustain: 0.85, release: 0.1, filterFreq: 1800, vibratoRate: 4.5, vibratoDepth: 2 }
  },
  alto_sax: {
    id: 'alto_sax',
    name: 'アルトサックス',
    shortName: 'A.Sax',
    family: 'sax',
    clef: 'treble',
    transpose: 9,
    keyLabel: 'E♭',
    range: { beginner: [52, 74], intermediate: [49, 79], advanced: [49, 82] },
    defaultRole: 'melody',
    color: '#fbbf24',
    gmProgram: 65,
    synth: { wave: 'sawtooth', harmonics: [1, 0.6, 0.4], attack: 0.035, decay: 0.12, sustain: 0.82, release: 0.12, filterFreq: 2200, vibratoRate: 5.2, vibratoDepth: 5 }
  },
  tenor_sax: {
    id: 'tenor_sax',
    name: 'テナーサックス',
    shortName: 'T.Sax',
    family: 'sax',
    clef: 'treble',
    transpose: 14,
    keyLabel: 'B♭',
    range: { beginner: [46, 67], intermediate: [44, 72], advanced: [44, 76] },
    defaultRole: 'harmony',
    color: '#f59e0b',
    gmProgram: 66,
    synth: { wave: 'sawtooth', harmonics: [1, 0.7, 0.3], attack: 0.04, decay: 0.12, sustain: 0.82, release: 0.14, filterFreq: 1650, vibratoRate: 4.8, vibratoDepth: 5 }
  },
  bari_sax: {
    id: 'bari_sax',
    name: 'バリトンサックス',
    shortName: 'B.Sax',
    family: 'sax',
    clef: 'treble',
    transpose: 21,
    keyLabel: 'E♭',
    range: { beginner: [38, 57], intermediate: [36, 62], advanced: [33, 66] },
    defaultRole: 'bass',
    color: '#d97706',
    gmProgram: 67,
    synth: { wave: 'sawtooth', harmonics: [1, 0.8, 0.4], attack: 0.05, decay: 0.15, sustain: 0.85, release: 0.15, filterFreq: 1100, vibratoRate: 4.0, vibratoDepth: 3 }
  },
  trumpet: {
    id: 'trumpet',
    name: 'B♭トランペット',
    shortName: 'Tp.',
    family: 'brass',
    clef: 'treble',
    transpose: 2,
    keyLabel: 'B♭',
    range: { beginner: [58, 74], intermediate: [55, 79], advanced: [54, 84] },
    defaultRole: 'melody',
    color: '#f43f5e',
    gmProgram: 56,
    synth: { wave: 'sawtooth', harmonics: [1, 0.9, 0.7], attack: 0.025, decay: 0.1, sustain: 0.85, release: 0.1, filterFreq: 2800, vibratoRate: 5.0, vibratoDepth: 3 }
  },
  horn: {
    id: 'horn',
    name: 'Fホルン',
    shortName: 'Hr.',
    family: 'brass',
    clef: 'treble',
    transpose: 7,
    keyLabel: 'F',
    range: { beginner: [48, 67], intermediate: [45, 72], advanced: [41, 77] },
    defaultRole: 'harmony',
    color: '#fb7185',
    gmProgram: 60,
    synth: { wave: 'triangle', harmonics: [1, 0.5, 0.2], attack: 0.06, decay: 0.15, sustain: 0.8, release: 0.16, filterFreq: 1300, vibratoRate: 4.2, vibratoDepth: 2 }
  },
  trombone: {
    id: 'trombone',
    name: 'トロンボーン',
    shortName: 'Tb.',
    family: 'brass',
    clef: 'bass',
    transpose: 0,
    keyLabel: 'C',
    range: { beginner: [45, 62], intermediate: [41, 67], advanced: [40, 72] },
    defaultRole: 'harmony',
    color: '#ec4899',
    gmProgram: 57,
    synth: { wave: 'sawtooth', harmonics: [1, 0.75, 0.5], attack: 0.04, decay: 0.12, sustain: 0.84, release: 0.14, filterFreq: 1500, vibratoRate: 4.5, vibratoDepth: 3 }
  },
  bassoon: {
    id: 'bassoon',
    name: 'ファゴット',
    shortName: 'Fg.',
    family: 'woodwind',
    clef: 'bass',
    transpose: 0,
    keyLabel: 'C',
    range: { beginner: [41, 60], intermediate: [36, 65], advanced: [34, 70] },
    defaultRole: 'bass',
    color: '#a855f7',
    gmProgram: 70,
    synth: { wave: 'sawtooth', harmonics: [1, 0.6, 0.3], attack: 0.05, decay: 0.12, sustain: 0.8, release: 0.14, filterFreq: 1200, vibratoRate: 4.3, vibratoDepth: 2 }
  },
  tuba: {
    id: 'tuba',
    name: 'チューバ',
    shortName: 'Tub.',
    family: 'brass',
    clef: 'bass',
    transpose: 0,
    keyLabel: 'C',
    range: { beginner: [34, 50], intermediate: [29, 55], advanced: [28, 58] },
    defaultRole: 'bass',
    color: '#c084fc',
    gmProgram: 58,
    synth: { wave: 'triangle', harmonics: [1, 0.6, 0.2], attack: 0.06, decay: 0.15, sustain: 0.88, release: 0.18, filterFreq: 700, vibratoRate: 3.5, vibratoDepth: 1.5 }
  }
};

export const ENSEMBLE_PRESETS = [
  {
    id: 'flute_duo',
    name: 'フルート二重奏 (2管・役割交代)',
    description: 'フルート2本でメロディと対旋律を曲中で交換',
    defaultSwapInterval: 4,
    parts: [
      { instrumentId: 'flute', label: 'Flute 1', role: 'melody' },
      { instrumentId: 'flute', label: 'Flute 2', role: 'counter' }
    ]
  },
  {
    id: 'horn_section_3',
    name: 'ホーンセクション (3管)',
    description: 'ポップス・ファンクの定番3管編成',
    parts: [
      { instrumentId: 'trumpet', label: 'Trumpet', role: 'melody' },
      { instrumentId: 'alto_sax', label: 'Alto Sax', role: 'harmony' },
      { instrumentId: 'trombone', label: 'Trombone', role: 'bass' }
    ]
  },
  {
    id: 'sax_quartet',
    name: 'サックス四重奏',
    description: 'アルト2・テナー・バリトンの王道編成',
    parts: [
      { instrumentId: 'alto_sax', label: 'Alto Sax 1', role: 'melody' },
      { instrumentId: 'alto_sax', label: 'Alto Sax 2', role: 'harmony' },
      { instrumentId: 'tenor_sax', label: 'Tenor Sax', role: 'counter' },
      { instrumentId: 'bari_sax', label: 'Baritone Sax', role: 'bass' }
    ]
  },
  {
    id: 'brass_quintet',
    name: '金管五重奏',
    description: 'トランペット2・ホルン・トロンボーン・チューバ',
    parts: [
      { instrumentId: 'trumpet', label: 'Trumpet 1', role: 'melody' },
      { instrumentId: 'trumpet', label: 'Trumpet 2', role: 'harmony' },
      { instrumentId: 'horn', label: 'F Horn', role: 'counter' },
      { instrumentId: 'trombone', label: 'Trombone', role: 'harmony' },
      { instrumentId: 'tuba', label: 'Tuba', role: 'bass' }
    ]
  },
  {
    id: 'woodwind_quintet',
    name: '木管五重奏',
    description: 'フルート・オーボエ・クラリネット・ホルン・ファゴット',
    parts: [
      { instrumentId: 'flute', label: 'Flute', role: 'melody' },
      { instrumentId: 'oboe', label: 'Oboe', role: 'counter' },
      { instrumentId: 'clarinet', label: 'Clarinet', role: 'harmony' },
      { instrumentId: 'horn', label: 'F Horn', role: 'harmony' },
      { instrumentId: 'bassoon', label: 'Bassoon', role: 'bass' }
    ]
  },
  {
    id: 'bigband_frontline',
    name: 'ジャズ・フロントライン (5管)',
    description: 'トランペット・アルト・テナー・トロンボーン・バリトン',
    parts: [
      { instrumentId: 'trumpet', label: 'Trumpet', role: 'melody' },
      { instrumentId: 'alto_sax', label: 'Alto Sax', role: 'harmony' },
      { instrumentId: 'tenor_sax', label: 'Tenor Sax', role: 'counter' },
      { instrumentId: 'trombone', label: 'Trombone', role: 'harmony' },
      { instrumentId: 'bari_sax', label: 'Baritone Sax', role: 'bass' }
    ]
  }
];

export const ARRANGEMENT_DIRECTIONS = [
  { id: 'faithful', name: '原曲忠実', description: 'メロディを際立たせ、素直なハーモニーで支える' },
  { id: 'gorgeous', name: 'ゴージャス / 華やか', description: 'テンションノートと厚いボイシング、装飾音を活用' },
  { id: 'rhythmic', name: 'リズミック / ソリッド', description: 'シンコペーションやキメ（ヒット）を多用したグルーヴ重視' },
  { id: 'ballad', name: 'バラード / 抒情的', description: 'ロングトーンのパッドと滑らかな対旋律で美しく聴かせる' },
  { id: 'contrapuntal', name: '対旋律重視', description: '各パートが独立して歌うポリフォニックな絡み合い' }
];

export const GENRES = [
  { id: 'jazz', name: 'ジャズ / スウィング' },
  { id: 'pops', name: 'ポップス / J-POP' },
  { id: 'funk', name: 'ファンク / ソウル' },
  { id: 'wind_band', name: '吹奏楽 / マーチ' },
  { id: 'classical', name: 'クラシック / 室内楽' },
  { id: 'bossanova', name: 'ボサノバ / ラテン' }
];

export const LENGTH_OPTIONS = [
  { id: 'auto', name: '原曲通り (読込小節数に合わせる)' },
  { id: 8, name: '8小節 (ショート / ワンコーラス抜粋)' },
  { id: 16, name: '16小節 (標準 / A-B構成)' },
  { id: 32, name: '32小節 (フルコーラス / AABA)' }
];

export const DIFFICULTY_OPTIONS = [
  { id: 'beginner', name: '初級 (無理のない音域・シンプル)' },
  { id: 'intermediate', name: '中級 (標準的なアンサンブル)' },
  { id: 'advanced', name: '上級 (広い音域・高度なボイシング)' }
];

export const ROLE_SWAP_OPTIONS = [
  { id: 0, name: 'なし (役割固定)' },
  { id: 4, name: '4小節ごとに役割交換' },
  { id: 8, name: '8小節ごとに役割交換' }
];

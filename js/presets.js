/**
 * リードシート・プリセット集
 * 各小節: { chord: string, notes: Array<{ pitch: string|null, duration: number }> }
 * duration は拍単位 (4/4なら1小節=4拍)
 */
export const LEAD_SHEET_PRESETS = [
  {
    id: 'autumn_breeze',
    title: 'Autumn Breeze (Jazz Standard Style)',
    key: 'Bb',
    bpm: 124,
    timeSignature: '4/4',
    defaultGenre: 'jazz',
    chordsText: 'Cm7 | F7 | Bbmaj7 | Ebmaj7 | Am7b5 | D7 | Gm7 | G7',
    melodyText: [
      'G4:1 A4:1 Bb4:2',
      'C5:2.5 A4:1.5',
      'F4:1 G4:1 A4:2',
      'Bb4:3 R:1',
      'Eb4:1 F4:1 G4:2',
      'A4:2.5 F#4:1.5',
      'G4:3 R:1',
      'G4:1 A4:1 Bb4:1 B4:1'
    ].join('\n')
  },
  {
    id: 'city_lights',
    title: 'City Lights (Pop / City Pop)',
    key: 'C',
    bpm: 112,
    timeSignature: '4/4',
    defaultGenre: 'pops',
    chordsText: 'Fmaj7 | G7 | Em7 | Am7 | Dm7 | G7 | Cmaj7 | C7',
    melodyText: [
      'A4:1.5 G4:0.5 E4:1 G4:1',
      'B4:1.5 A4:0.5 G4:2',
      'G4:1.5 E4:0.5 D4:1 E4:1',
      'C5:2.5 B4:1.5',
      'A4:1 G4:1 F4:1 E4:1',
      'D4:1.5 E4:0.5 G4:2',
      'E4:3 R:1',
      'G4:1 A4:1 Bb4:1 C5:1'
    ].join('\n')
  },
  {
    id: 'brass_funk',
    title: 'Midnight Horn Groove (Funk)',
    key: 'Eb',
    bpm: 106,
    timeSignature: '4/4',
    defaultGenre: 'funk',
    chordsText: 'Cm7 | F7 | Cm7 | F7 | Ab7 | G7 | Cm7 | G7',
    melodyText: [
      'C5:0.5 R:0.5 Bb4:0.5 G4:0.5 C5:1 R:1',
      'Eb5:0.5 D5:0.5 C5:1 A4:1 R:1',
      'C5:0.5 R:0.5 Bb4:0.5 G4:0.5 F4:1 G4:1',
      'A4:1.5 C5:1.5 R:1',
      'Eb5:1 C5:0.5 Bb4:0.5 Ab4:1 G4:1',
      'F4:1 G4:1 B4:2',
      'C5:2 R:1 G4:1',
      'B4:0.5 C5:0.5 D5:1 G4:2'
    ].join('\n')
  },
  {
    id: 'morning_march',
    title: 'Morning Parade (Wind Band)',
    key: 'F',
    bpm: 120,
    timeSignature: '4/4',
    defaultGenre: 'wind_band',
    chordsText: 'F | C7 | Dm | Bb | F | Bb | C7 | F',
    melodyText: [
      'C5:1 A4:1 F4:1 A4:1',
      'G4:1.5 A4:0.5 Bb4:2',
      'A4:1 F4:1 D4:1 F4:1',
      'G4:2 F4:2',
      'A4:1 C5:1 F5:1 D5:1',
      'C5:1.5 Bb4:0.5 A4:2',
      'G4:1 A4:1 Bb4:1 C5:1',
      'F4:3 R:1'
    ].join('\n')
  }
];

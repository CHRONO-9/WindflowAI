/**
 * 管楽器アレンジ生成エンジン
 * - デモモード: ジャンル・方向性・難易度・編成に応じたルールベース編曲
 * - Gemini APIモード: 設定されたAPIキーで構造化JSONアレンジを生成
 */
import { INSTRUMENTS, ARRANGEMENT_DIRECTIONS, GENRES } from './instruments.js';
import { parseChordSymbol, clampToRange, nearestPitchClass } from './musicTheory.js';
import { normalizeLeadSheetLength } from './leadSheetParser.js';

/**
 * メインエントリポイント
 */
export async function generateArrangement({
  leadSheet,
  parts,
  direction,
  genre,
  lengthBars,
  difficulty,
  swapInterval = 0,
  customInstruction = '',
  apiKey = '',
  model = 'gemini-2.5-flash'
}) {
  const normalized = normalizeLeadSheetLength(leadSheet, lengthBars);

  if (apiKey && apiKey.trim().length > 10) {
    try {
      return await generateWithGemini({
        leadSheet: normalized,
        parts,
        direction,
        genre,
        difficulty,
        swapInterval,
        customInstruction,
        apiKey: apiKey.trim(),
        model
      });
    } catch (err) {
      console.warn('Gemini API呼び出しに失敗したためデモモードにフォールバックします:', err);
      const fallback = generateDemoArrangement({
        leadSheet: normalized,
        parts,
        direction,
        genre,
        difficulty,
        swapInterval,
        customInstruction
      });
      fallback.engineNote = `Gemini APIエラー (${err.message}) のためデモエンジンで生成しました`;
      return fallback;
    }
  }

  return generateDemoArrangement({
    leadSheet: normalized,
    parts,
    direction,
    genre,
    difficulty,
    swapInterval,
    customInstruction
  });
}

/**
 * デモモード: 音楽理論ベースの管楽器アレンジャー
 */
function generateDemoArrangement({ leadSheet, parts, direction, genre, difficulty, swapInterval = 0, customInstruction }) {
  const bpb = leadSheet.beatsPerBar || 4;
  const totalBeats = leadSheet.measures.length * bpb;
  const instNote = customInstruction.toLowerCase();
  const boostEnergy = /盛|派手|強|フォルテ|パワフル|up|bright/.test(instNote);
  const softenEnergy = /静|優|弱|ピアノ|ソフト|calm|soft/.test(instNote);

  // 役割交換の対象ペアを特定（melody と 最初の counter または harmony）
  const melodyIdx = parts.findIndex(p => p.role === 'melody');
  let partnerIdx = parts.findIndex((p, i) => i !== melodyIdx && p.role === 'counter');
  if (partnerIdx === -1) {
    partnerIdx = parts.findIndex((p, i) => i !== melodyIdx && p.role === 'harmony');
  }
  const canSwap = swapInterval > 0 && melodyIdx !== -1 && partnerIdx !== -1;

  const tracks = parts.map((part, partIdx) => {
    const inst = INSTRUMENTS[part.instrumentId] || INSTRUMENTS.trumpet;
    const [minMidi, maxMidi] = inst.range[difficulty] || inst.range.intermediate;
    const notes = [];

    // 同じ役割の何番目か（ハーモニーのボイシング分散用）
    const harmonyRank = parts
      .slice(0, partIdx)
      .filter(p => p.role === part.role).length;

    for (let mIdx = 0; mIdx < leadSheet.measures.length; mIdx++) {
      const measure = leadSheet.measures[mIdx];
      const barStart = mIdx * bpb;
      const chord = parseChordSymbol(measure.chord);
      const chordPcs = chord.intervals.map(iv => (chord.rootPc + iv) % 12);
      const nextMeasure = leadSheet.measures[(mIdx + 1) % leadSheet.measures.length];
      const nextChord = parseChordSymbol(nextMeasure.chord);

      // セクションに応じた役割スワップ判定
      let activeRole = part.role;
      if (canSwap) {
        const isSwappedSection = Math.floor(mIdx / swapInterval) % 2 === 1;
        if (isSwappedSection) {
          if (partIdx === melodyIdx) activeRole = parts[partnerIdx].role;
          else if (partIdx === partnerIdx) activeRole = 'melody';
        }
      }

      // セクションに応じたダイナミクス変化（後半盛り上げ）
      const progress = mIdx / Math.max(1, leadSheet.measures.length - 1);
      let baseVel = 0.72 + (progress > 0.5 ? 0.1 : 0);
      if (direction === 'gorgeous' || direction === 'rhythmic') baseVel += 0.08;
      if (direction === 'ballad') baseVel -= 0.1;
      if (boostEnergy) baseVel += 0.12;
      if (softenEnergy) baseVel -= 0.14;
      baseVel = Math.max(0.4, Math.min(0.98, baseVel));

      if (activeRole === 'melody') {
        for (const n of measure.notes) {
          if (n.midi === null) continue;
          const pitched = clampToRange(n.midi, minMidi, maxMidi);
          const dur = direction === 'rhythmic' || genre === 'funk'
            ? Math.max(0.25, n.duration * 0.8)
            : n.duration * 0.95;
          notes.push({
            midi: pitched,
            startBeat: barStart + n.startBeat,
            duration: dur,
            velocity: Math.min(1, baseVel + 0.1),
            articulation: genre === 'funk' ? 'staccato' : (direction === 'ballad' ? 'legato' : 'normal')
          });
        }
      } else if (activeRole === 'bass') {
        const bassCenter = Math.round(minMidi + (maxMidi - minMidi) * 0.35);
        const rootMidi = nearestPitchClass(bassCenter, chord.bassPc, minMidi, maxMidi);
        const fifthPc = (chord.rootPc + 7) % 12;
        const thirdPc = (chord.rootPc + (chord.intervals[1] ?? 4)) % 12;
        const fifthMidi = nearestPitchClass(rootMidi + 4, fifthPc, minMidi, maxMidi);
        const thirdMidi = nearestPitchClass(rootMidi + 2, thirdPc, minMidi, maxMidi);
        const approachMidi = nearestPitchClass(rootMidi, (nextChord.bassPc + 11) % 12, minMidi, maxMidi);

        if (genre === 'jazz') {
          // ウォーキングベース (4分音符)
          const walk = [rootMidi, thirdMidi, fifthMidi, approachMidi];
          for (let b = 0; b < bpb; b++) {
            notes.push({
              midi: walk[b % walk.length],
              startBeat: barStart + b,
              duration: 0.9,
              velocity: baseVel,
              articulation: 'normal'
            });
          }
        } else if (genre === 'funk') {
          // ファンキーなシンコペーションベース
          notes.push({ midi: rootMidi, startBeat: barStart, duration: 0.5, velocity: baseVel + 0.08, articulation: 'accent' });
          notes.push({ midi: rootMidi, startBeat: barStart + 0.75, duration: 0.5, velocity: baseVel, articulation: 'staccato' });
          notes.push({ midi: fifthMidi, startBeat: barStart + 2, duration: 0.5, velocity: baseVel, articulation: 'staccato' });
          notes.push({ midi: approachMidi, startBeat: barStart + 3.5, duration: 0.5, velocity: baseVel + 0.05, articulation: 'accent' });
        } else if (genre === 'bossanova') {
          // ボサノバの付点4分 + 8分ベース
          notes.push({ midi: rootMidi, startBeat: barStart, duration: 1.4, velocity: baseVel, articulation: 'normal' });
          notes.push({ midi: fifthMidi, startBeat: barStart + 1.5, duration: 0.45, velocity: baseVel - 0.05, articulation: 'normal' });
          notes.push({ midi: fifthMidi, startBeat: barStart + 2, duration: 1.4, velocity: baseVel, articulation: 'normal' });
          notes.push({ midi: rootMidi, startBeat: barStart + 3.5, duration: 0.45, velocity: baseVel - 0.05, articulation: 'normal' });
        } else if (genre === 'wind_band' || genre === 'classical') {
          // 2ビート（ルート - 5度）
          notes.push({ midi: rootMidi, startBeat: barStart, duration: 1.8, velocity: baseVel, articulation: 'normal' });
          notes.push({ midi: fifthMidi, startBeat: barStart + 2, duration: 1.8, velocity: baseVel - 0.05, articulation: 'normal' });
        } else {
          // ポップス / バラード
          if (direction === 'ballad') {
            notes.push({ midi: rootMidi, startBeat: barStart, duration: bpb * 0.95, velocity: baseVel, articulation: 'legato' });
          } else {
            notes.push({ midi: rootMidi, startBeat: barStart, duration: 1.5, velocity: baseVel, articulation: 'normal' });
            notes.push({ midi: rootMidi, startBeat: barStart + 1.5, duration: 0.5, velocity: baseVel - 0.08, articulation: 'normal' });
            notes.push({ midi: fifthMidi, startBeat: barStart + 2, duration: 1.8, velocity: baseVel, articulation: 'normal' });
          }
        }
      } else if (activeRole === 'counter') {
        // 対旋律（メロディの隙間を埋める動き・オブリガート）
        const center = Math.round((minMidi + maxMidi) / 2);
        const guidePc1 = chordPcs[1] ?? chord.rootPc;
        const guidePc2 = chordPcs[3] ?? chordPcs[2] ?? chord.rootPc;
        const n1 = nearestPitchClass(center, guidePc1, minMidi, maxMidi);
        const n2 = nearestPitchClass(n1 + 2, guidePc2, minMidi, maxMidi);
        const n3 = nearestPitchClass(n2 - 1, chordPcs[2] ?? chord.rootPc, minMidi, maxMidi);

        if (direction === 'contrapuntal' || direction === 'gorgeous') {
          notes.push({ midi: n1, startBeat: barStart + 0.5, duration: 1.25, velocity: baseVel - 0.05, articulation: 'legato' });
          notes.push({ midi: n2, startBeat: barStart + 2.0, duration: 0.75, velocity: baseVel, articulation: 'normal' });
          notes.push({ midi: n3, startBeat: barStart + 2.75, duration: 1.0, velocity: baseVel - 0.05, articulation: 'legato' });
        } else if (direction === 'rhythmic' || genre === 'funk') {
          notes.push({ midi: n1, startBeat: barStart + 1.5, duration: 0.5, velocity: baseVel, articulation: 'staccato' });
          notes.push({ midi: n2, startBeat: barStart + 2.5, duration: 0.5, velocity: baseVel, articulation: 'accent' });
          notes.push({ midi: n3, startBeat: barStart + 3.5, duration: 0.5, velocity: baseVel - 0.05, articulation: 'staccato' });
        } else {
          // 滑らかなロングトーン＋解決
          notes.push({ midi: n1, startBeat: barStart, duration: 2.0, velocity: baseVel - 0.08, articulation: 'legato' });
          notes.push({ midi: n2, startBeat: barStart + 2.0, duration: 1.8, velocity: baseVel - 0.06, articulation: 'legato' });
        }
      } else {
        // harmony (内声ボイシング)
        const targetCenter = Math.round(minMidi + (maxMidi - minMidi) * (0.55 - harmonyRank * 0.12));
        // テンション追加（gorgeous / jazz）
        const toneIdx = (harmonyRank + 1) % chordPcs.length;
        let pc = chordPcs[toneIdx];
        if ((direction === 'gorgeous' || genre === 'jazz') && harmonyRank === 0 && chordPcs.length >= 4) {
          pc = (chord.rootPc + 14) % 12; // 9th
        }
        const pitch = nearestPitchClass(targetCenter, pc, minMidi, maxMidi);

        if (direction === 'rhythmic' || genre === 'funk') {
          // リズミックなホーンヒット
          notes.push({ midi: pitch, startBeat: barStart, duration: 0.5, velocity: baseVel, articulation: 'accent' });
          notes.push({ midi: pitch, startBeat: barStart + 1.5, duration: 0.5, velocity: baseVel - 0.05, articulation: 'staccato' });
          notes.push({ midi: pitch, startBeat: barStart + 2.5, duration: 0.75, velocity: baseVel, articulation: 'accent' });
        } else if (genre === 'jazz') {
          // ジャズ・コンピング風
          notes.push({ midi: pitch, startBeat: barStart + 0.5, duration: 1.0, velocity: baseVel - 0.08, articulation: 'normal' });
          notes.push({ midi: pitch, startBeat: barStart + 2.5, duration: 1.0, velocity: baseVel - 0.05, articulation: 'normal' });
        } else if (direction === 'ballad' || direction === 'faithful') {
          // 温かいパッド
          notes.push({ midi: pitch, startBeat: barStart, duration: bpb * 0.94, velocity: baseVel - 0.1, articulation: 'legato' });
        } else {
          // 標準的な2拍単位のバッキング
          notes.push({ midi: pitch, startBeat: barStart, duration: 1.8, velocity: baseVel - 0.08, articulation: 'normal' });
          notes.push({ midi: pitch, startBeat: barStart + 2, duration: 1.8, velocity: baseVel - 0.08, articulation: 'normal' });
        }
      }
    }

    return {
      id: `track_${partIdx}_${part.instrumentId}`,
      instrumentId: part.instrumentId,
      label: part.label,
      role: part.role,
      color: inst.color,
      muted: false,
      solo: false,
      volume: part.role === 'melody' ? 0.9 : (part.role === 'bass' ? 0.85 : 0.72),
      notes
    };
  });

  const dirObj = ARRANGEMENT_DIRECTIONS.find(d => d.id === direction);
  const genreObj = GENRES.find(g => g.id === genre);

  return {
    title: leadSheet.title,
    key: leadSheet.key,
    bpm: leadSheet.bpm,
    timeSignature: leadSheet.timeSignature,
    beatsPerBar: bpb,
    totalBars: leadSheet.measures.length,
    totalBeats,
    chords: leadSheet.measures.map(m => m.chord),
    tracks,
    engineMode: 'demo',
    engineNote: `デモエンジンで生成 (${genreObj?.name || genre} / ${dirObj?.name || direction}${canSwap ? ` / ${swapInterval}小節ごとに役割交換` : ''})`
  };
}

/**
 * Gemini API 連携（APIキー設定時）
 */
async function generateWithGemini({ leadSheet, parts, direction, genre, difficulty, swapInterval = 0, customInstruction, apiKey, model }) {
  const bpb = leadSheet.beatsPerBar || 4;
  const totalBeats = leadSheet.measures.length * bpb;

  const partSpecs = parts.map((p, idx) => {
    const inst = INSTRUMENTS[p.instrumentId] || INSTRUMENTS.trumpet;
    const range = inst.range[difficulty] || inst.range.intermediate;
    return `${idx}: ${p.label} (id=${p.instrumentId}, role=${p.role}, midiRange=[${range[0]},${range[1]}])`;
  }).join('\n');

  const prompt = `あなたはプロの管楽器アレンジャーです。以下のリードシートをもとに、指定された管楽器編成のアレンジをJSONで生成してください。

# 楽曲情報
- タイトル: ${leadSheet.title}
- キー: ${leadSheet.key}, BPM: ${leadSheet.bpm}, 拍子: ${leadSheet.timeSignature}, 小節数: ${leadSheet.measures.length} (総拍数: ${totalBeats})
- ジャンル: ${genre}
- アレンジ方向性: ${direction}
- 難易度: ${difficulty}
- 曲中での役割交換: ${swapInterval > 0 ? `${swapInterval}小節ごとにメロディ担当パートと対旋律/ハーモニー担当パートの役割を交換してください` : 'なし（役割固定）'}
- 追加指示: ${customInstruction || 'なし'}

# リードシート (小節ごとのコードと原曲メロディ: midi値, startBeatは小節内拍位置, durationは拍数)
${JSON.stringify(leadSheet.measures)}

# 管楽器パート構成
${partSpecs}

# 出力形式 (厳密なJSONのみ出力)
{
  "tracks": [
    {
      "partIndex": 0,
      "notes": [
        { "midi": 67, "startBeat": 0, "duration": 1.0, "velocity": 0.8 }
      ]
    }
  ]
}
# 重要な制約
1. **メロディの忠実な反映**: 各小節においてメロディを担当するパートは、上記「リードシート」の原曲メロディ（midi音高とリズム）を必ず忠実に演奏してください（楽器の音域外の場合のみオクターブ調整可）。勝手に別のメロディに作り変えないでください。
2. **伴奏・ハモリ・対旋律**: メロディ以外のパートは、コード進行と原曲メロディを引き立てるようにボイシング・対旋律・ベースラインを作成してください。
3. 各パートのmidi値は必ず指定されたmidiRange内に収め、startBeatは0以上${totalBeats}未満（曲頭からの通算拍数）にしてください。`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.7 }
    })
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }

  const data = await res.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) throw new Error('空のレスポンス');

  const parsed = JSON.parse(rawText);
  if (!Array.isArray(parsed.tracks)) throw new Error('JSON形式が不正');

  const tracks = parts.map((part, idx) => {
    const inst = INSTRUMENTS[part.instrumentId] || INSTRUMENTS.trumpet;
    const [minMidi, maxMidi] = inst.range[difficulty] || inst.range.intermediate;
    const aiTrack = parsed.tracks.find(t => t.partIndex === idx) || parsed.tracks[idx] || { notes: [] };
    const cleanNotes = (aiTrack.notes || [])
      .filter(n => typeof n.midi === 'number' && typeof n.startBeat === 'number' && n.startBeat >= 0 && n.startBeat < totalBeats)
      .map(n => ({
        midi: clampToRange(Math.round(n.midi), minMidi, maxMidi),
        startBeat: Math.max(0, Number(n.startBeat)),
        duration: Math.max(0.25, Math.min(bpb, Number(n.duration) || 1)),
        velocity: Math.max(0.3, Math.min(1, Number(n.velocity) || 0.78)),
        articulation: 'normal'
      }));

    return {
      id: `track_${idx}_${part.instrumentId}`,
      instrumentId: part.instrumentId,
      label: part.label,
      role: part.role,
      color: inst.color,
      muted: false,
      solo: false,
      volume: part.role === 'melody' ? 0.9 : 0.78,
      notes: cleanNotes
    };
  });

  return {
    title: leadSheet.title,
    key: leadSheet.key,
    bpm: leadSheet.bpm,
    timeSignature: leadSheet.timeSignature,
    beatsPerBar: bpb,
    totalBars: leadSheet.measures.length,
    totalBeats,
    chords: leadSheet.measures.map(m => m.chord),
    tracks,
    engineMode: 'gemini',
    engineNote: `Gemini API (${model}) で生成しました`
  };
}

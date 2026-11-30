/**
 * 管楽器アレンジ生成エンジン (Gemini API 専用)
 */
import { INSTRUMENTS } from './instruments.js';
import { clampToRange } from './musicTheory.js';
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
  model = 'gemini-4-hydrogen'
}) {
  if (!apiKey || apiKey.trim().length <= 10) {
    throw new Error('Gemini APIキーが設定されていません。右上の設定ボタンからAPIキーを登録してください。');
  }

  const normalized = normalizeLeadSheetLength(leadSheet, lengthBars);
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
  const bodyStr = JSON.stringify({
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0.7 }
  });

  let res;
  for (let attempt = 0; attempt < 3; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90000);
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: bodyStr
      });
    } catch (err) {
      if (err.name === 'AbortError') {
        throw new Error('Gemini APIがタイムアウトしました (90秒)');
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }

    if ((res.status === 503 || res.status === 500) && attempt < 2) {
      await new Promise(r => setTimeout(r, 2000 * (attempt + 1)));
      continue;
    }
    break;
  }

  if (!res.ok) {
    const errData = await res.json().catch(() => null);
    const errMsg = errData?.error?.message || '';
    throw new Error(errMsg ? `HTTP ${res.status}: ${errMsg}` : `HTTP ${res.status}`);
  }

  const data = await res.json();
  const partsList = data?.candidates?.[0]?.content?.parts || [];
  const rawText = (partsList.find(p => !p.thought && typeof p.text === 'string') || partsList[partsList.length - 1])?.text;
  if (!rawText) throw new Error('空のレスポンス');

  const cleanedJson = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  let parsed;
  try {
    parsed = JSON.parse(cleanedJson);
  } catch (e) {
    throw new Error(`AIの応答JSONの解析に失敗しました (${e.message})`);
  }
  if (!Array.isArray(parsed.tracks)) throw new Error('AIの応答JSONにtracks配列がありません');

  const melodyIdx = parts.findIndex(p => p.role === 'melody');
  let partnerIdx = parts.findIndex((p, i) => i !== melodyIdx && p.role === 'counter');
  if (partnerIdx === -1) {
    partnerIdx = parts.findIndex((p, i) => i !== melodyIdx && p.role === 'harmony');
  }
  const canSwap = swapInterval > 0 && melodyIdx !== -1 && partnerIdx !== -1;

  const tracks = parts.map((part, idx) => {
    const inst = INSTRUMENTS[part.instrumentId] || INSTRUMENTS.trumpet;
    const [minMidi, maxMidi] = inst.range[difficulty] || inst.range.intermediate;
    const aiTrack = parsed.tracks.find(t => t.partIndex === idx) || parsed.tracks[idx] || { notes: [] };
    const aiNotes = (aiTrack.notes || [])
      .filter(n => typeof n.midi === 'number' && typeof n.startBeat === 'number' && n.startBeat >= 0 && n.startBeat < totalBeats)
      .map(n => ({
        midi: clampToRange(Math.round(n.midi), minMidi, maxMidi),
        startBeat: Math.max(0, Number(n.startBeat)),
        duration: Math.max(0.25, Math.min(bpb, Number(n.duration) || 1)),
        velocity: Math.max(0.3, Math.min(1, Number(n.velocity) || 0.78)),
        articulation: 'normal'
      }));

    // メロディ担当小節は原曲リードシートの音符を忠実に反映し、伴奏・対旋律小節はAI生成結果を採用
    const cleanNotes = [];
    for (let mIdx = 0; mIdx < leadSheet.measures.length; mIdx++) {
      const barStart = mIdx * bpb;
      const barEnd = barStart + bpb;
      let activeRole = part.role;
      if (canSwap) {
        const isSwappedSection = Math.floor(mIdx / swapInterval) % 2 === 1;
        if (isSwappedSection) {
          if (idx === melodyIdx) activeRole = parts[partnerIdx].role;
          else if (idx === partnerIdx) activeRole = 'melody';
        }
      }

      if (activeRole === 'melody') {
        for (const n of leadSheet.measures[mIdx].notes) {
          if (n.midi === null || n.midi === undefined) continue;
          cleanNotes.push({
            midi: clampToRange(n.midi, minMidi, maxMidi),
            startBeat: barStart + n.startBeat,
            duration: Math.max(0.25, n.duration * 0.95),
            velocity: 0.88,
            articulation: 'normal'
          });
        }
      } else {
        cleanNotes.push(...aiNotes.filter(n => n.startBeat >= barStart - 0.01 && n.startBeat < barEnd - 0.01));
      }
    }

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

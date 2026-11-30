/**
 * リードシート変換・パーサー
 * 1. テキスト形式（コード進行 + メロディ記法） -> 標準リードシートオブジェクト
 * 2. MusicXML（ピアノ譜 / リードシート） -> 標準リードシートオブジェクトに自動変換
 * 3. Standard MIDI File (.mid)（ピアノ譜含む） -> 標準リードシートオブジェクトに自動変換
 */
import { noteNameToMidi, midiToNoteName, detectChordFromPitchClasses, parseChordSymbol } from './musicTheory.js';

/**
 * テキスト入力からリードシートを構築
 */
export function parseLeadSheetText({ title, key, bpm, timeSignature, chordsText, melodyText }) {
  const [beatsPerBar, beatUnit] = (timeSignature || '4/4').split('/').map(Number);
  const bpb = beatsPerBar || 4;

  const rawChords = (chordsText || 'C | G7 | Am7 | F')
    .split(/[|\n]+/)
    .map(s => s.trim())
    .filter(Boolean);

  const rawMelodyLines = (melodyText || '')
    .split('\n')
    .map(s => s.trim())
    .filter(Boolean);

  const barCount = Math.max(rawChords.length, rawMelodyLines.length, 4);
  const measures = [];

  for (let i = 0; i < barCount; i++) {
    const chord = rawChords[i % rawChords.length] || 'C';
    const line = rawMelodyLines[i] || '';
    const notes = [];
    let currentBeat = 0;

    if (line) {
      const tokens = line.split(/\s+/).filter(Boolean);
      for (const tok of tokens) {
        const [pitchStr, durStr] = tok.split(':');
        const duration = Math.max(0.25, parseFloat(durStr) || 1);
        const midi = noteNameToMidi(pitchStr);
        if (currentBeat < bpb) {
          const clampedDur = Math.min(duration, bpb - currentBeat);
          notes.push({
            midi, // null = rest
            startBeat: currentBeat,
            duration: clampedDur
          });
          currentBeat += clampedDur;
        }
      }
    }

    if (notes.length === 0) {
      notes.push({ midi: null, startBeat: 0, duration: bpb });
    }

    measures.push({ index: i, chord, notes });
  }

  return {
    title: title || 'Untitled Lead Sheet',
    key: key || 'C',
    bpm: Number(bpm) || 120,
    timeSignature: `${bpb}/${beatUnit || 4}`,
    beatsPerBar: bpb,
    measures
  };
}

/**
 * リードシートを指定小節数（8 / 16 / 32等）に拡張またはトリミング
 */
export function normalizeLeadSheetLength(leadSheet, targetBars) {
  const src = leadSheet.measures;
  if (!src || src.length === 0) return leadSheet;
  const measures = [];
  for (let i = 0; i < targetBars; i++) {
    const base = src[i % src.length];
    measures.push({
      index: i,
      chord: base.chord,
      notes: base.notes.map(n => ({ ...n }))
    });
  }
  return { ...leadSheet, measures };
}

/**
 * MusicXMLファイル（ピアノ譜やリードシート）を読み込み、
 * トップメロディ抽出 + 和音からのコード推定でリードシートへ自動変換する
 */
export function parseMusicXmlToLeadSheet(xmlText, fileName = 'Imported Score') {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const parts = Array.from(doc.querySelectorAll('part'));
  if (parts.length === 0) {
    throw new Error('有効なMusicXMLパートが見つかりませんでした。');
  }

  const titleEl = doc.querySelector('work-title') || doc.querySelector('movement-title');
  const title = titleEl?.textContent?.trim() || fileName.replace(/\.(musicxml|xml)$/i, '');

  // 最初のパート（ピアノ譜の場合は大譜表で全音が入っていることが多い）を解析
  const firstPart = parts[0];
  const xmlMeasures = Array.from(firstPart.querySelectorAll('measure'));

  let divisions = 1;
  let beatsPerBar = 4;
  let bpm = 120;
  let keyName = 'C';
  const fifthsToKey = {
    '-7': 'Cb', '-6': 'Gb', '-5': 'Db', '-4': 'Ab', '-3': 'Eb', '-2': 'Bb', '-1': 'F',
    '0': 'C', '1': 'G', '2': 'D', '3': 'A', '4': 'E', '5': 'B', '6': 'F#', '7': 'C#'
  };

  const tempoEl = doc.querySelector('sound[tempo]');
  if (tempoEl) {
    const t = parseFloat(tempoEl.getAttribute('tempo'));
    if (!isNaN(t) && t > 20 && t < 300) bpm = Math.round(t);
  }

  const stepToPc = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const measures = [];

  for (let mIdx = 0; mIdx < xmlMeasures.length; mIdx++) {
    const mEl = xmlMeasures[mIdx];
    const divEl = mEl.querySelector('attributes > divisions');
    if (divEl) divisions = Math.max(1, parseInt(divEl.textContent, 10) || 1);
    const fifthsEl = mEl.querySelector('attributes > key > fifths');
    if (fifthsEl) {
      const f = fifthsEl.textContent.trim();
      if (fifthsToKey[f]) keyName = fifthsToKey[f];
    }
    const beatsEl = mEl.querySelector('attributes > time > beats');
    if (beatsEl) beatsPerBar = Math.max(2, parseInt(beatsEl.textContent, 10) || 4);

    // 明示的なコード記号（harmony要素）があれば優先使用
    let explicitChord = null;
    const harmEl = mEl.querySelector('harmony');
    if (harmEl) {
      const rootStep = harmEl.querySelector('root > root-step')?.textContent || 'C';
      const rootAlter = parseInt(harmEl.querySelector('root > root-alter')?.textContent || '0', 10);
      const kindText = harmEl.querySelector('kind')?.getAttribute('text') || harmEl.querySelector('kind')?.textContent || '';
      const altStr = rootAlter === 1 ? '#' : rootAlter === -1 ? 'b' : '';
      let suffix = '';
      if (kindText.includes('minor-seventh') || kindText === 'm7') suffix = 'm7';
      else if (kindText.includes('major-seventh') || kindText === 'maj7') suffix = 'maj7';
      else if (kindText.includes('dominant') || kindText === '7') suffix = '7';
      else if (kindText.includes('minor') || kindText === 'm') suffix = 'm';
      else if (kindText.includes('dim')) suffix = 'dim';
      explicitChord = `${rootStep}${altStr}${suffix}`;
    }

    // 音符イベントを収集（ピアノ譜の右手/左手を統合し、タイムラインごとに最高音をメロディに）
    const events = [];
    let cursor = 0;
    let lastNoteStart = 0;

    for (const child of Array.from(mEl.children)) {
      if (child.tagName === 'backup') {
        const dur = parseInt(child.querySelector('duration')?.textContent || '0', 10);
        cursor = Math.max(0, cursor - dur / divisions);
      } else if (child.tagName === 'forward') {
        const dur = parseInt(child.querySelector('duration')?.textContent || '0', 10);
        cursor += dur / divisions;
      } else if (child.tagName === 'note') {
        if (child.querySelector('grace')) continue;
        const isChord = !!child.querySelector('chord');
        const isRest = !!child.querySelector('rest');
        const durVal = parseInt(child.querySelector('duration')?.textContent || '0', 10);
        const durBeats = Math.max(0.25, durVal / divisions);
        const startBeat = isChord ? lastNoteStart : cursor;

        if (!isRest) {
          const step = child.querySelector('pitch > step')?.textContent;
          const alter = parseInt(child.querySelector('pitch > alter')?.textContent || '0', 10);
          const oct = parseInt(child.querySelector('pitch > octave')?.textContent || '4', 10);
          if (step && stepToPc[step] !== undefined) {
            const midi = (oct + 1) * 12 + stepToPc[step] + alter;
            events.push({ midi, startBeat, duration: durBeats });
          }
        }
        if (!isChord) {
          lastNoteStart = cursor;
          cursor += durBeats;
        }
      }
    }

    // トップメロディ抽出（同時刻の最高音を採用）
    const byStart = new Map();
    for (const ev of events) {
      const key = Math.round(ev.startBeat * 4) / 4;
      const existing = byStart.get(key);
      if (!existing || ev.midi > existing.midi) {
        byStart.set(key, { midi: ev.midi, startBeat: key, duration: ev.duration });
      }
    }
    const melodyNotes = Array.from(byStart.values()).sort((a, b) => a.startBeat - b.startBeat);
    // 重なりを解消
    for (let i = 0; i < melodyNotes.length - 1; i++) {
      const gap = melodyNotes[i + 1].startBeat - melodyNotes[i].startBeat;
      if (melodyNotes[i].duration > gap) melodyNotes[i].duration = Math.max(0.25, gap);
    }

    const allPcs = events.map(e => e.midi % 12);
    const chord = explicitChord || detectChordFromPitchClasses(allPcs);

    measures.push({
      index: mIdx,
      chord,
      notes: melodyNotes.length > 0 ? melodyNotes : [{ midi: null, startBeat: 0, duration: beatsPerBar }]
    });
  }

  return {
    ...leadSheetToTextSummary({
      title,
      key: keyName,
      bpm,
      timeSignature: `${beatsPerBar}/4`,
      beatsPerBar,
      measures: measures.slice(0, 32)
    }),
    rawMusicXml: xmlText
  };
}

/**
 * Standard MIDI File (.mid) を読み込み、ピアノ譜等からリードシートへ自動変換する
 */
export function parseMidiToLeadSheet(arrayBuffer, fileName = 'Imported MIDI') {
  const view = new DataView(arrayBuffer);
  let offset = 0;

  const readStr = (len) => {
    let s = '';
    for (let i = 0; i < len; i++) s += String.fromCharCode(view.getUint8(offset++));
    return s;
  };
  const readVarLen = () => {
    let val = 0;
    while (offset < view.byteLength) {
      const b = view.getUint8(offset++);
      val = (val << 7) | (b & 0x7f);
      if ((b & 0x80) === 0) break;
    }
    return val;
  };

  if (readStr(4) !== 'MThd') {
    throw new Error('有効なMIDIファイルではありません。');
  }
  const headerLen = view.getUint32(offset); offset += 4;
  offset += 2; // format
  const trackCount = view.getUint16(offset); offset += 2;
  const ticksPerBeat = view.getUint16(offset); offset += 2;
  if (headerLen > 6) offset += headerLen - 6;

  let bpm = 120;
  let beatsPerBar = 4;
  const allNotes = [];

  for (let t = 0; t < trackCount && offset < view.byteLength; t++) {
    if (readStr(4) !== 'MTrk') break;
    const trackLen = view.getUint32(offset); offset += 4;
    const trackEnd = offset + trackLen;
    let tick = 0;
    let runningStatus = 0;
    const active = new Map();

    while (offset < trackEnd) {
      tick += readVarLen();
      let status = view.getUint8(offset);
      if (status < 0x80) {
        status = runningStatus;
      } else {
        offset++;
        if (status < 0xf0) runningStatus = status;
      }

      const type = status & 0xf0;
      if (type === 0x90) {
        const note = view.getUint8(offset++);
        const vel = view.getUint8(offset++);
        if (vel > 0) {
          active.set(note, tick);
        } else if (active.has(note)) {
          const startTick = active.get(note);
          active.delete(note);
          allNotes.push({
            midi: note,
            startBeat: startTick / ticksPerBeat,
            duration: Math.max(0.25, (tick - startTick) / ticksPerBeat)
          });
        }
      } else if (type === 0x80) {
        const note = view.getUint8(offset++);
        offset++; // vel
        if (active.has(note)) {
          const startTick = active.get(note);
          active.delete(note);
          allNotes.push({
            midi: note,
            startBeat: startTick / ticksPerBeat,
            duration: Math.max(0.25, (tick - startTick) / ticksPerBeat)
          });
        }
      } else if (type === 0xa0 || type === 0xb0 || type === 0xe0) {
        offset += 2;
      } else if (type === 0xc0 || type === 0xd0) {
        offset += 1;
      } else if (status === 0xff) {
        const metaType = view.getUint8(offset++);
        const len = readVarLen();
        if (metaType === 0x51 && len === 3) {
          const usPerBeat = (view.getUint8(offset) << 16) | (view.getUint8(offset + 1) << 8) | view.getUint8(offset + 2);
          bpm = Math.round(60000000 / usPerBeat);
        } else if (metaType === 0x58 && len >= 2) {
          beatsPerBar = view.getUint8(offset);
        }
        offset += len;
      } else if (status === 0xf0 || status === 0xf7) {
        const len = readVarLen();
        offset += len;
      }
    }
    offset = trackEnd;
  }

  if (allNotes.length === 0) {
    throw new Error('MIDIファイル内に音符が見つかりませんでした。');
  }

  const maxBeat = Math.max(...allNotes.map(n => n.startBeat + n.duration));
  const barCount = Math.min(32, Math.max(4, Math.ceil(maxBeat / beatsPerBar)));
  const measures = [];

  for (let m = 0; m < barCount; m++) {
    const barStart = m * beatsPerBar;
    const barEnd = barStart + beatsPerBar;
    const inBar = allNotes.filter(n => n.startBeat >= barStart - 0.05 && n.startBeat < barEnd - 0.05);

    const byStart = new Map();
    for (const n of inBar) {
      const rel = Math.max(0, Math.round((n.startBeat - barStart) * 4) / 4);
      const cur = byStart.get(rel);
      if (!cur || n.midi > cur.midi) {
        byStart.set(rel, { midi: n.midi, startBeat: rel, duration: Math.min(n.duration, beatsPerBar - rel) });
      }
    }
    const melodyNotes = Array.from(byStart.values()).sort((a, b) => a.startBeat - b.startBeat);
    const chord = detectChordFromPitchClasses(inBar.map(n => n.midi % 12));

    measures.push({
      index: m,
      chord,
      notes: melodyNotes.length > 0 ? melodyNotes : [{ midi: null, startBeat: 0, duration: beatsPerBar }]
    });
  }

  return leadSheetToTextSummary({
    title: fileName.replace(/\.(mid|midi)$/i, ''),
    key: 'C',
    bpm,
    timeSignature: `${beatsPerBar}/4`,
    beatsPerBar,
    measures
  });
}

/**
 * リードシートオブジェクトにエディタ表示用のテキスト表現を付与
 */
export function leadSheetToTextSummary(ls) {
  const chordsText = ls.measures.map(m => m.chord).join(' | ');
  const melodyText = ls.measures.map(m =>
    m.notes.map(n => `${n.midi ? midiToNoteName(n.midi) : 'R'}:${Number(n.duration.toFixed(2))}`).join(' ')
  ).join('\n');
  return { ...ls, chordsText, melodyText };
}

/**
 * PDFリードシートを読み込み、リードシートオブジェクトへ変換する
 * - Gemini APIキーがある場合: PDFをそのままマルチモーダル解析し、メロディ＋コードを高精度抽出
 * - デモモードの場合: PDF.jsでテキストからコード進行・BPMを自動抽出し、ガイドメロディを補完
 */
export async function parsePdfToLeadSheet(arrayBuffer, fileName = 'Imported PDF', { apiKey = '', model = 'gemini-2.5-flash', onProgress = null } = {}) {
  const title = fileName.replace(/\.pdf$/i, '');
  const report = (pct, msg) => { if (typeof onProgress === 'function') onProgress(pct, msg); };

  // 1. Gemini APIキーがある場合は、ジャズ譜やスキャンPDFにも強いマルチモーダル解析を優先使用
  let geminiFallbackReason = '';
  if (apiKey && apiKey.trim().length > 10) {
    try {
      report(20, 'PDFページを画像変換中...');
      const pageImages = await renderPdfPagesToBase64Png(arrayBuffer, 2, (p, total) => {
        report(20 + Math.round((p / total) * 25), `PDFページを画像変換中 (${p}/${total})...`);
      });
      report(55, `Gemini (${model}) で五線譜を解析中...`);
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;
      const prompt = `あなたは楽譜読み取り（OMR）の専門家です。添付された楽譜画像（リードシートまたはピアノ譜）の五線譜を1小節ずつ丁寧に読み取り、メロディの音高・リズムとコード記号を以下の厳密なJSON形式のみで出力してください。
{
  "title": "曲名",
  "key": "C",
  "bpm": 120,
  "timeSignature": "4/4",
  "measures": [
    {
      "chord": "Cm7",
      "notes": [
        { "pitch": "G4", "duration": 1.0 },
        { "pitch": "Bb4", "duration": 1.0 },
        { "pitch": "R", "duration": 2.0 }
      ]
    }
  ]
}
重要な制約:
- 調号（シャープ・フラット）と音部記号（ト音記号等）を必ず考慮して実音の音名("C4", "Bb4", "F#5"など)にしてください。
- 休符は "R" にしてください。
- durationは拍数(全音符=4.0, 二分音符=2.0, 付点四分=1.5, 四分音符=1.0, 八分音符=0.5, 十六分音符=0.25)。
- 各小節のduration合計が拍子（例: 4/4なら4.0）と一致するようにしてください。
- 最大32小節まで読み取ってください。`;

      const imageParts = pageImages.map(img => ({
        inline_data: { mime_type: img.mimeType, data: img.data }
      }));

      const res = await fetchWithTimeout(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }, ...imageParts] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.1 }
        })
      }, 60000);

      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        geminiFallbackReason = `Gemini APIエラー (HTTP ${res.status}): ${errBody.slice(0, 120)}`;
      } else {
        const data = await res.json();
        const partsList = data?.candidates?.[0]?.content?.parts || [];
        const rawText = (partsList.find(p => !p.thought && typeof p.text === 'string') || partsList[partsList.length - 1])?.text;
        if (rawText) {
          const cleanedJson = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
          const parsed = JSON.parse(cleanedJson);
          if (Array.isArray(parsed.measures) && parsed.measures.length > 0) {
            const bpb = parseInt((parsed.timeSignature || '4/4').split('/')[0], 10) || 4;
            const measures = parsed.measures.slice(0, 32).map((m, idx) => {
              let cursor = 0;
              const notes = (m.notes || []).map(n => {
                const dur = Math.max(0.25, Number(n.duration) || 1);
                const startBeat = cursor;
                cursor += dur;
                const midi = typeof n.midi === 'number' ? n.midi : noteNameToMidi(n.pitch ?? n.note);
                return { midi, startBeat, duration: dur };
              });
              return {
                index: idx,
                chord: m.chord || 'C',
                notes: notes.length > 0 ? notes : [{ midi: null, startBeat: 0, duration: bpb }]
              };
            });
            return {
              ...leadSheetToTextSummary({
                title: parsed.title || title,
                key: parsed.key || 'C',
                bpm: Number(parsed.bpm) || 120,
                timeSignature: parsed.timeSignature || `${bpb}/4`,
                beatsPerBar: bpb,
                measures
              }),
              parseNote: `Gemini (${model}) でPDF画像からメロディとコードを読み取りました`
            };
          }
        }
        geminiFallbackReason = 'Geminiから有効な小節データが返りませんでした';
      }
    } catch (err) {
      geminiFallbackReason = `Gemini PDF解析エラー: ${err.message}`;
      console.warn(geminiFallbackReason);
    }
  }

  // 2. ローカル Audiveris OMR サーバー (/api/omr) へのフォールバック（APIキー未設定時・Gemini失敗時）
  report(65, 'ローカルOMR (Audiveris) で解析中...');
  try {
    const omrRes = await fetchWithTimeout('/api/omr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/pdf' },
      body: arrayBuffer
    }, 180000);
    if (omrRes.ok) {
      const omrData = await omrRes.json();
      if (omrData.musicxml) {
        const ls = parseMusicXmlToLeadSheet(omrData.musicxml, fileName);
        return {
          ...ls,
          parseNote: geminiFallbackReason
            ? `${geminiFallbackReason} のため Audiveris で変換しました`
            : 'Audiveris (専用OMR) でPDFをMusicXMLに変換し、メロディとコードを高精度抽出しました'
        };
      }
    }
  } catch (err) {
    console.warn('ローカルOMRエンドポイント未接続:', err);
  }

  // 2. デモモード / フォールバック: PDF.js でテキストからコード進行を抽出
  report(70, 'PDFテキストからコードを抽出中...');
  const extractedText = await extractTextFromPdf(arrayBuffer);
  const chordRegex = /\b([A-G](?:#|b)?(?:maj7|maj9|m7b5|m7|m9|m6|dim7|dim|aug|sus4|sus2|7sus4|add9|m|7|9|6|13)?(?:\/[A-G](?:#|b)?)?)\b/g;
  const rawMatches = [];
  let match;
  while ((match = chordRegex.exec(extractedText)) !== null) {
    const token = match[1];
    // 通常の英単語("A", "Am"など)の誤検出を減らすため、単独1文字は前後文脈または記号付き優先
    if (token.length === 1 && !/[A-G]/.test(token)) continue;
    rawMatches.push(token);
  }

  // BPM抽出
  let bpm = 120;
  const bpmMatch = extractedText.match(/(?:BPM|tempo|♩\s*=|q\s*=)\s*(\d{2,3})/i);
  if (bpmMatch) {
    const v = parseInt(bpmMatch[1], 10);
    if (v >= 40 && v <= 240) bpm = v;
  }

  if (rawMatches.length === 0) {
    if (geminiFallbackReason) {
      throw new Error(`${geminiFallbackReason}（スキャンPDFのためテキスト抽出にもフォールバックできませんでした）`);
    }
    throw new Error('PDFからテキスト形式のコード記号を検出できませんでした（スキャン画像PDFの場合は、右上の「DEMO MODE」からGemini APIキーを設定すると画像楽譜も読み取れます）。');
  }

  const chords = rawMatches.slice(0, 32);
  const bpb = 4;
  const measures = chords.map((chordStr, idx) => ({
    index: idx,
    chord: chordStr,
    notes: [{ midi: null, startBeat: 0, duration: bpb }]
  }));

  return {
    ...leadSheetToTextSummary({
      title,
      key: chords[0].replace(/[^A-G#b].*$/, '') || 'C',
      bpm,
      timeSignature: '4/4',
      beatsPerBar: bpb,
      measures
    }),
    parseNote: geminiFallbackReason
      ? `${geminiFallbackReason}（コードのみ抽出しました）`
      : 'デモモード: PDFからコードのみ抽出しました（五線譜のメロディ読取には右上の「DEMO MODE」からGemini APIキーを設定してください）'
  };
}

async function ensurePdfJs() {
  if (!window.pdfjsLib) {
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
      script.onload = resolve;
      script.onerror = () => reject(new Error('PDF.jsの読み込みに失敗しました'));
      document.head.appendChild(script);
    });
    if (window.pdfjsLib) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
  }
}

async function fetchWithTimeout(url, options, timeoutMs = 45000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(`タイムアウトしました (${Math.round(timeoutMs / 1000)}秒)`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function renderPdfPagesToBase64Png(arrayBuffer, maxPages = 2, onPage = null) {
  await ensurePdfJs();
  const pdf = await window.pdfjsLib.getDocument({ data: arrayBuffer.slice(0) }).promise;
  const count = Math.min(pdf.numPages, maxPages);
  const images = [];
  for (let p = 1; p <= count; p++) {
    if (onPage) onPage(p, count);
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1.5 });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    images.push({ mimeType: 'image/jpeg', data: dataUrl.split(',')[1] });
  }
  return images;
}

async function extractTextFromPdf(arrayBuffer) {
  await ensurePdfJs();
  const pdf = await window.pdfjsLib.getDocument({ data: arrayBuffer.slice(0) }).promise;
  let fullText = '';
  const maxPages = Math.min(pdf.numPages, 4);
  for (let p = 1; p <= maxPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    fullText += content.items.map(it => it.str).join(' ') + '\n';
  }
  return fullText;
}

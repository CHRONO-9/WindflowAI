/**
 * MusicXML & Standard MIDI File (.mid) エクスポーター
 */
import { INSTRUMENTS } from './instruments.js';
import { midiToXmlPitch } from './musicTheory.js';

/**
 * MusicXML文字列を生成
 * transposed = true の場合、各管楽器の移調譜として出力
 */
export function exportToMusicXML(arrangement, transposed = true) {
  const divisions = 4; // 16分音符 = 1 division
  const bpb = arrangement.beatsPerBar || 4;
  const barDivs = bpb * divisions;

  const partListXml = arrangement.tracks.map((track, idx) => {
    const inst = INSTRUMENTS[track.instrumentId] || INSTRUMENTS.trumpet;
    const label = transposed ? `${track.label} (${inst.keyLabel})` : `${track.label} (C)`;
    return `    <score-part id="P${idx + 1}">
      <part-name>${escapeXml(label)}</part-name>
      <part-abbreviation>${escapeXml(inst.shortName)}</part-abbreviation>
    </score-part>`;
  }).join('\n');

  const partsXml = arrangement.tracks.map((track, idx) => {
    const inst = INSTRUMENTS[track.instrumentId] || INSTRUMENTS.trumpet;
    const shift = transposed ? inst.transpose : 0;
    const clefSign = inst.clef === 'bass' ? 'F' : 'G';
    const clefLine = inst.clef === 'bass' ? 4 : 2;

    let measuresXml = '';
    for (let m = 0; m < arrangement.totalBars; m++) {
      const barStart = m * bpb;
      const barEnd = barStart + bpb;
      const barNotes = track.notes
        .filter(n => n.startBeat >= barStart - 0.01 && n.startBeat < barEnd - 0.01)
        .sort((a, b) => a.startBeat - b.startBeat);

      measuresXml += `    <measure number="${m + 1}">\n`;
      if (m === 0) {
        measuresXml += `      <attributes>
        <divisions>${divisions}</divisions>
        <key><fifths>0</fifths></key>
        <time><beats>${bpb}</beats><beat-type>4</beat-type></time>
        <clef><sign>${clefSign}</sign><line>${clefLine}</line></clef>${transposed && inst.transpose !== 0 ? `
        <transpose><diatonic>${Math.round(inst.transpose * 7 / 12)}</diatonic><chromatic>${-inst.transpose}</chromatic></transpose>` : ''}
      </attributes>
      <direction placement="above">
        <direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${arrangement.bpm}</per-minute></metronome></direction-type>
        <sound tempo="${arrangement.bpm}"/>
      </direction>\n`;
      }

      let cursorDiv = 0;
      for (const n of barNotes) {
        if (cursorDiv >= barDivs) break;
        const startDiv = Math.max(cursorDiv, Math.round((n.startBeat - barStart) * divisions));
        if (startDiv >= barDivs) break;
        if (startDiv > cursorDiv) {
          measuresXml += xmlRest(startDiv - cursorDiv);
          cursorDiv = startDiv;
        }
        const durDiv = Math.min(barDivs - cursorDiv, Math.max(1, Math.round(n.duration * divisions)));
        if (durDiv <= 0) continue;
        const writtenMidi = n.midi + shift;
        const p = midiToXmlPitch(writtenMidi, true);
        const isDotted = durDiv === 3 || durDiv === 6 || durDiv === 12;
        measuresXml += `      <note>
        <pitch><step>${p.step}</step>${p.alter !== 0 ? `<alter>${p.alter}</alter>` : ''}<octave>${p.octave}</octave></pitch>
        <duration>${durDiv}</duration>
        <type>${divsToNoteType(durDiv)}</type>${isDotted ? '\n        <dot/>' : ''}
      </note>\n`;
        cursorDiv += durDiv;
      }

      if (cursorDiv < barDivs) {
        measuresXml += xmlRest(barDivs - cursorDiv);
      }
      measuresXml += `    </measure>\n`;
    }

    return `  <part id="P${idx + 1}">\n${measuresXml}  </part>`;
  }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1">
  <work><work-title>${escapeXml(arrangement.title)}</work-title></work>
  <part-list>
${partListXml}
  </part-list>
${partsXml}
</score-partwise>`;
}

function xmlRest(durDiv) {
  const isDotted = durDiv === 3 || durDiv === 6 || durDiv === 12;
  return `      <note><rest/><duration>${durDiv}</duration><type>${divsToNoteType(durDiv)}</type>${isDotted ? '<dot/>' : ''}</note>\n`;
}

function divsToNoteType(d) {
  if (d >= 16) return 'whole';
  if (d >= 8) return 'half';
  if (d >= 4) return 'quarter';
  if (d >= 2) return 'eighth';
  return '16th';
}

function escapeXml(str) {
  return String(str || '').replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
}

/**
 * Standard MIDI File (Format 1) バイナリ生成
 */
export function exportToMidiBytes(arrangement) {
  const ticksPerBeat = 480;
  const trackChunks = [];

  // テンポトラック
  const usPerBeat = Math.round(60000000 / (arrangement.bpm || 120));
  const tempoTrack = [
    0x00, 0xff, 0x51, 0x03, (usPerBeat >> 16) & 0xff, (usPerBeat >> 8) & 0xff, usPerBeat & 0xff,
    0x00, 0xff, 0x2f, 0x00
  ];
  trackChunks.push(buildChunk('MTrk', tempoTrack));

  arrangement.tracks.forEach((track, idx) => {
    const channel = idx % 16 === 9 ? 10 : idx % 16; // ch10(9)はドラムなので回避
    const inst = INSTRUMENTS[track.instrumentId] || INSTRUMENTS.trumpet;
    const events = [];

    // Program Change
    events.push({ tick: 0, bytes: [0xc0 | channel, inst.gmProgram || 56] });

    for (const n of track.notes) {
      const startTick = Math.max(0, Math.round(n.startBeat * ticksPerBeat));
      const endTick = Math.max(startTick + 30, Math.round((n.startBeat + n.duration) * ticksPerBeat));
      const vel = Math.max(20, Math.min(127, Math.round((n.velocity ?? 0.8) * 127)));
      events.push({ tick: startTick, bytes: [0x90 | channel, n.midi & 0x7f, vel] });
      events.push({ tick: endTick, bytes: [0x80 | channel, n.midi & 0x7f, 0] });
    }

    events.sort((a, b) => a.tick - b.tick);

    const bytes = [];
    let lastTick = 0;
    for (const ev of events) {
      const delta = Math.max(0, ev.tick - lastTick);
      lastTick = ev.tick;
      writeVarLen(bytes, delta);
      bytes.push(...ev.bytes);
    }
    bytes.push(0x00, 0xff, 0x2f, 0x00);
    trackChunks.push(buildChunk('MTrk', bytes));
  });

  const numTracks = trackChunks.length;
  const header = buildChunk('MThd', [
    0x00, 0x01,
    (numTracks >> 8) & 0xff, numTracks & 0xff,
    (ticksPerBeat >> 8) & 0xff, ticksPerBeat & 0xff
  ]);

  const totalLen = header.length + trackChunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  out.set(header, pos); pos += header.length;
  for (const chunk of trackChunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out;
}

function buildChunk(typeStr, dataBytes) {
  const len = dataBytes.length;
  const chunk = new Uint8Array(8 + len);
  for (let i = 0; i < 4; i++) chunk[i] = typeStr.charCodeAt(i);
  chunk[4] = (len >>> 24) & 0xff;
  chunk[5] = (len >>> 16) & 0xff;
  chunk[6] = (len >>> 8) & 0xff;
  chunk[7] = len & 0xff;
  chunk.set(dataBytes, 8);
  return chunk;
}

function writeVarLen(arr, val) {
  let buffer = val & 0x7f;
  while ((val >>= 7) > 0) {
    buffer <<= 8;
    buffer |= (val & 0x7f) | 0x80;
  }
  while (true) {
    arr.push(buffer & 0xff);
    if (buffer & 0x80) buffer >>= 8;
    else break;
  }
}

export function triggerDownload(content, filename, mimeType) {
  const blob = content instanceof Uint8Array
    ? new Blob([content], { type: mimeType })
    : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * WindFlow AI — メインUIコントローラ
 */
import {
  INSTRUMENTS,
  ENSEMBLE_PRESETS,
  ARRANGEMENT_DIRECTIONS,
  GENRES,
  LENGTH_OPTIONS,
  DIFFICULTY_OPTIONS,
  ROLE_SWAP_OPTIONS
} from './instruments.js';
import { midiToNoteName } from './musicTheory.js';
import {
  parseLeadSheetText,
  parseMusicXmlToLeadSheet,
  parseMidiToLeadSheet,
  parsePdfToLeadSheet
} from './leadSheetParser.js';
import { generateArrangement } from './arrangerEngine.js';
import { WindAudioEngine } from './audioEngine.js';
import { exportToMusicXML, exportToMidiBytes, triggerDownload } from './exporters.js';

const STORAGE_KEY_API = 'windflow_gemini_api_key';
const STORAGE_KEY_MODEL = 'windflow_gemini_model';

const state = {
  title: 'Untitled Lead Sheet',
  key: 'C',
  bpm: 120,
  timeSignature: '4/4',
  parts: ENSEMBLE_PRESETS[0].parts.map(p => ({ ...p })),
  genre: 'jazz',
  direction: 'gorgeous',
  lengthBars: 16,
  difficulty: 'intermediate',
  swapInterval: ENSEMBLE_PRESETS[0].defaultSwapInterval || 0,
  transposed: true,
  activeView: 'pianoroll', // 'pianoroll' | 'score'
  arrangement: null,
  currentBeat: 0,
  apiKey: localStorage.getItem(STORAGE_KEY_API) || '',
  apiModel: localStorage.getItem(STORAGE_KEY_MODEL) || 'gemini-2.5-flash'
};

const audio = new WindAudioEngine();

// DOM参照
const el = {
  btnPlay: document.getElementById('btnPlay'),
  btnStop: document.getElementById('btnStop'),
  btnLoop: document.getElementById('btnLoop'),
  lcdPosition: document.getElementById('lcdPosition'),
  inputBpm: document.getElementById('inputBpm'),
  lcdKey: document.getElementById('lcdKey'),
  btnTranspose: document.getElementById('btnTranspose'),
  btnExportXml: document.getElementById('btnExportXml'),
  btnExportMidi: document.getElementById('btnExportMidi'),
  btnApiSettings: document.getElementById('btnApiSettings'),
  apiStatusLabel: document.getElementById('apiStatusLabel'),

  fileImport: document.getElementById('fileImport'),
  inputChords: document.getElementById('inputChords'),
  inputMelody: document.getElementById('inputMelody'),

  selectEnsemble: document.getElementById('selectEnsemble'),
  partsList: document.getElementById('partsList'),
  btnAddPart: document.getElementById('btnAddPart'),

  selectGenre: document.getElementById('selectGenre'),
  selectDirection: document.getElementById('selectDirection'),
  selectLength: document.getElementById('selectLength'),
  selectDifficulty: document.getElementById('selectDifficulty'),
  selectRoleSwap: document.getElementById('selectRoleSwap'),
  btnGenerate: document.getElementById('btnGenerate'),

  tabPianoRoll: document.getElementById('tabPianoRoll'),
  tabScore: document.getElementById('tabScore'),
  engineNote: document.getElementById('engineNote'),
  pianoRollView: document.getElementById('pianoRollView'),
  pianoRollCanvas: document.getElementById('pianoRollCanvas'),
  scoreView: document.getElementById('scoreView'),

  mixerArea: document.getElementById('mixerArea'),
  inputRefine: document.getElementById('inputRefine'),
  btnRefine: document.getElementById('btnRefine'),

  apiModal: document.getElementById('apiModal'),
  inputApiKey: document.getElementById('inputApiKey'),
  inputApiModel: document.getElementById('inputApiModel'),
  btnClearApiKey: document.getElementById('btnClearApiKey'),
  btnCloseModal: document.getElementById('btnCloseModal'),
  btnSaveApiKey: document.getElementById('btnSaveApiKey')
};

function init() {
  populateSelects();
  el.inputBpm.value = state.bpm;
  el.lcdKey.textContent = state.key;
  el.selectGenre.value = state.genre;
  renderPartsList();
  updateApiBadge();
  bindEvents();
  el.engineNote.textContent = 'PDF / MIDI / MusicXML を読み込むか、コードとメロディを入力して「AI管楽器アレンジを生成」を押してください';
}

function populateSelects() {
  ENSEMBLE_PRESETS.forEach(e => {
    const opt = document.createElement('option');
    opt.value = e.id;
    opt.textContent = `${e.name} — ${e.description}`;
    el.selectEnsemble.appendChild(opt);
  });

  GENRES.forEach(g => {
    const opt = document.createElement('option');
    opt.value = g.id;
    opt.textContent = g.name;
    el.selectGenre.appendChild(opt);
  });

  ARRANGEMENT_DIRECTIONS.forEach(d => {
    const opt = document.createElement('option');
    opt.value = d.id;
    opt.textContent = `${d.name} (${d.description.slice(0, 14)}...)`;
    el.selectDirection.appendChild(opt);
  });
  el.selectDirection.value = state.direction;

  LENGTH_OPTIONS.forEach(l => {
    const opt = document.createElement('option');
    opt.value = l.id;
    opt.textContent = l.name;
    el.selectLength.appendChild(opt);
  });
  el.selectLength.value = String(state.lengthBars);

  DIFFICULTY_OPTIONS.forEach(d => {
    const opt = document.createElement('option');
    opt.value = d.id;
    opt.textContent = d.name;
    el.selectDifficulty.appendChild(opt);
  });
  el.selectDifficulty.value = state.difficulty;

  ROLE_SWAP_OPTIONS.forEach(r => {
    const opt = document.createElement('option');
    opt.value = r.id;
    opt.textContent = r.name;
    el.selectRoleSwap.appendChild(opt);
  });
  el.selectRoleSwap.value = String(state.swapInterval);
}

function renderPartsList() {
  el.partsList.innerHTML = '';
  const instList = Object.values(INSTRUMENTS);
  const roles = [
    { id: 'melody', label: 'メロディ' },
    { id: 'harmony', label: 'ハーモニー' },
    { id: 'counter', label: '対旋律' },
    { id: 'bass', label: 'ベース' }
  ];

  state.parts.forEach((part, idx) => {
    const inst = INSTRUMENTS[part.instrumentId] || INSTRUMENTS.trumpet;
    const row = document.createElement('div');
    row.className = 'part-row';

    const colorBar = document.createElement('div');
    colorBar.className = 'part-color';
    colorBar.style.background = inst.color;

    const instSelect = document.createElement('select');
    instList.forEach(i => {
      const opt = document.createElement('option');
      opt.value = i.id;
      opt.textContent = `${i.name} (${i.keyLabel})`;
      if (i.id === part.instrumentId) opt.selected = true;
      instSelect.appendChild(opt);
    });
    instSelect.onchange = () => {
      const nextInst = INSTRUMENTS[instSelect.value];
      part.instrumentId = nextInst.id;
      part.label = nextInst.name;
      renderPartsList();
    };

    const roleSelect = document.createElement('select');
    roles.forEach(r => {
      const opt = document.createElement('option');
      opt.value = r.id;
      opt.textContent = r.label;
      if (r.id === part.role) opt.selected = true;
      roleSelect.appendChild(opt);
    });
    roleSelect.onchange = () => { part.role = roleSelect.value; };

    const removeBtn = document.createElement('button');
    removeBtn.className = 'part-remove';
    removeBtn.textContent = '×';
    removeBtn.title = 'パート削除';
    removeBtn.onclick = () => {
      if (state.parts.length <= 1) return;
      state.parts.splice(idx, 1);
      renderPartsList();
    };

    row.append(colorBar, instSelect, roleSelect, removeBtn);
    el.partsList.appendChild(row);
  });
}

async function runGenerate(customInstruction = '') {
  el.btnGenerate.disabled = true;
  el.btnGenerate.textContent = '生成中...';
  el.engineNote.textContent = state.apiKey ? 'Gemini APIで管楽器アレンジを生成中...' : 'デモエンジンで生成中...';

  try {
    const leadSheet = parseLeadSheetText({
      title: state.title,
      key: state.key,
      bpm: Number(el.inputBpm.value) || state.bpm,
      timeSignature: state.timeSignature,
      chordsText: el.inputChords.value,
      melodyText: el.inputMelody.value
    });

    const arr = await generateArrangement({
      leadSheet,
      parts: state.parts,
      direction: el.selectDirection.value,
      genre: el.selectGenre.value,
      lengthBars: Number(el.selectLength.value) || 16,
      difficulty: el.selectDifficulty.value,
      swapInterval: Number(el.selectRoleSwap.value) || 0,
      customInstruction,
      apiKey: state.apiKey,
      model: state.apiModel
    });

    state.arrangement = arr;
    audio.setArrangement(arr);
    el.engineNote.textContent = arr.engineNote;
    renderMixer();
    renderStage();
  } catch (err) {
    el.engineNote.textContent = `エラー: ${err.message}`;
  } finally {
    el.btnGenerate.disabled = false;
    el.btnGenerate.textContent = '✦ AI管楽器アレンジを生成';
  }
}

function renderStage() {
  if (!state.arrangement) return;
  if (state.activeView === 'pianoroll') {
    el.pianoRollView.style.display = 'block';
    el.scoreView.style.display = 'none';
    drawPianoRoll();
  } else {
    el.pianoRollView.style.display = 'none';
    el.scoreView.style.display = 'block';
    renderScoreTable();
  }
}

/**
 * DAW風マルチトラック・ピアノロール描画
 */
function drawPianoRoll() {
  const arr = state.arrangement;
  if (!arr) return;

  const canvas = el.pianoRollCanvas;
  const ctx = canvas.getContext('2d');
  const headerW = 148;
  const rulerH = 44;
  const laneH = 74;
  const beatW = 36;

  const totalW = headerW + arr.totalBeats * beatW + 30;
  const totalH = rulerH + arr.tracks.length * laneH + 20;

  const dpr = window.devicePixelRatio || 1;
  canvas.width = totalW * dpr;
  canvas.height = totalH * dpr;
  canvas.style.width = `${totalW}px`;
  canvas.style.height = `${totalH}px`;
  ctx.scale(dpr, dpr);

  // 背景
  ctx.fillStyle = '#090c12';
  ctx.fillRect(0, 0, totalW, totalH);

  // ルーラー背景
  ctx.fillStyle = '#111723';
  ctx.fillRect(0, 0, totalW, rulerH);
  ctx.strokeStyle = '#252f44';
  ctx.beginPath();
  ctx.moveTo(0, rulerH);
  ctx.lineTo(totalW, rulerH);
  ctx.stroke();

  // 小節グリッド & コードネーム
  for (let m = 0; m < arr.totalBars; m++) {
    const x = headerW + m * arr.beatsPerBar * beatW;
    ctx.strokeStyle = '#2c3852';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, totalH);
    ctx.stroke();

    // 拍グリッド
    ctx.strokeStyle = '#171f2e';
    for (let b = 1; b < arr.beatsPerBar; b++) {
      const bx = x + b * beatW;
      ctx.beginPath();
      ctx.moveTo(bx, rulerH);
      ctx.lineTo(bx, totalH);
      ctx.stroke();
    }

    // 小節番号
    ctx.fillStyle = '#8b9bb4';
    ctx.font = '600 10px monospace';
    ctx.fillText(`M${m + 1}`, x + 5, 14);

    // コードシンボル
    ctx.fillStyle = '#fbbf24';
    ctx.font = '700 12px monospace';
    ctx.fillText(arr.chords[m] || '', x + 5, 34);
  }

  // トラックレーン描画
  arr.tracks.forEach((track, tIdx) => {
    const y = rulerH + tIdx * laneH;
    const inst = INSTRUMENTS[track.instrumentId] || INSTRUMENTS.trumpet;
    const shift = state.transposed ? inst.transpose : 0;

    // レーン背景
    ctx.fillStyle = tIdx % 2 === 0 ? '#0c1018' : '#0f141e';
    ctx.fillRect(headerW, y, totalW - headerW, laneH);

    // トラックヘッダー
    ctx.fillStyle = '#131926';
    ctx.fillRect(0, y, headerW, laneH);
    ctx.fillStyle = track.color;
    ctx.fillRect(0, y, 5, laneH);

    ctx.fillStyle = track.muted ? '#5b677d' : '#e6edf7';
    ctx.font = '700 12px sans-serif';
    ctx.fillText(track.label, 12, y + 26);

    ctx.fillStyle = '#8b9bb4';
    ctx.font = '10px monospace';
    const keyInfo = state.transposed ? `in ${inst.keyLabel}` : 'in C (実音)';
    ctx.fillText(`${track.role.toUpperCase()} · ${keyInfo}`, 12, y + 44);

    // 区切り線
    ctx.strokeStyle = '#1e273a';
    ctx.beginPath();
    ctx.moveTo(0, y + laneH);
    ctx.lineTo(totalW, y + laneH);
    ctx.stroke();

    // ノートブロック描画（音高をレーン内Y座標にマッピング）
    const notes = track.notes;
    if (notes.length > 0) {
      const minP = Math.min(...notes.map(n => n.midi)) - 2;
      const maxP = Math.max(...notes.map(n => n.midi)) + 2;
      const span = Math.max(12, maxP - minP);

      for (const n of notes) {
        const nx = headerW + n.startBeat * beatW + 1;
        const nw = Math.max(10, n.duration * beatW - 2);
        const normY = 1 - (n.midi - minP) / span;
        const ny = y + 8 + normY * (laneH - 26);
        const nh = 16;

        ctx.fillStyle = track.muted ? 'rgba(100,116,139,0.35)' : track.color;
        ctx.globalAlpha = track.muted ? 0.45 : 0.88;
        ctx.beginPath();
        ctx.roundRect(nx, ny, nw, nh, 3);
        ctx.fill();
        ctx.globalAlpha = 1;

        if (nw >= 24) {
          ctx.fillStyle = '#070a10';
          ctx.font = '700 10px monospace';
          ctx.fillText(midiToNoteName(n.midi + shift), nx + 4, ny + 12);
        }
      }
    }
  });

  // 再生ヘッド
  const playX = headerW + state.currentBeat * beatW;
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(playX, 0);
  ctx.lineTo(playX, totalH);
  ctx.stroke();
}

/**
 * パート別スコア（記譜音）テーブル
 */
function renderScoreTable() {
  const arr = state.arrangement;
  if (!arr) return;

  let html = `<table class="score-table"><thead><tr><th>パート (${state.transposed ? '移調譜' : '実音 C'})</th>`;
  for (let m = 0; m < arr.totalBars; m++) {
    html += `<th>M${m + 1}<br><span style="color:#fbbf24">${arr.chords[m] || ''}</span></th>`;
  }
  html += '</tr></thead><tbody>';

  for (const track of arr.tracks) {
    const inst = INSTRUMENTS[track.instrumentId] || INSTRUMENTS.trumpet;
    const shift = state.transposed ? inst.transpose : 0;
    html += `<tr><td class="score-part-name" style="border-left:4px solid ${track.color}">${track.label}<br><span style="color:#8b9bb4;font-weight:400">${state.transposed ? inst.keyLabel : 'C'} / ${inst.clef}</span></td>`;

    for (let m = 0; m < arr.totalBars; m++) {
      const barStart = m * arr.beatsPerBar;
      const barEnd = barStart + arr.beatsPerBar;
      const notes = track.notes.filter(n => n.startBeat >= barStart - 0.01 && n.startBeat < barEnd - 0.01);
      const chips = notes.map(n => `<span class="note-chip">${midiToNoteName(n.midi + shift)}</span>`).join('');
      html += `<td>${chips || '<span style="color:#475569">—</span>'}</td>`;
    }
    html += '</tr>';
  }
  html += '</tbody></table>';
  el.scoreView.innerHTML = html;
}

/**
 * 下部ミキサー描画
 */
function renderMixer() {
  const arr = state.arrangement;
  if (!arr) return;
  el.mixerArea.innerHTML = '';

  arr.tracks.forEach(track => {
    const ch = document.createElement('div');
    ch.className = 'mixer-channel';

    const header = document.createElement('div');
    header.className = 'mixer-header';
    header.innerHTML = `<span class="mixer-dot" style="background:${track.color}"></span><span>${track.label}</span>`;

    const role = document.createElement('div');
    role.className = 'mixer-role';
    role.textContent = `${track.role.toUpperCase()} · ${track.notes.length} notes`;

    const ms = document.createElement('div');
    ms.className = 'mixer-ms';

    const btnM = document.createElement('button');
    btnM.className = `ms-btn ${track.muted ? 'mute-on' : ''}`;
    btnM.textContent = 'M';
    btnM.onclick = () => {
      track.muted = !track.muted;
      renderMixer();
      renderStage();
    };

    const btnS = document.createElement('button');
    btnS.className = `ms-btn ${track.solo ? 'solo-on' : ''}`;
    btnS.textContent = 'S';
    btnS.onclick = () => {
      track.solo = !track.solo;
      renderMixer();
      renderStage();
    };

    ms.append(btnM, btnS);

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.className = 'mixer-fader';
    slider.min = '0';
    slider.max = '1';
    slider.step = '0.02';
    slider.value = String(track.volume);
    slider.oninput = () => { track.volume = parseFloat(slider.value); };

    ch.append(header, role, ms, slider);
    el.mixerArea.appendChild(ch);
  });
}

function updateApiBadge() {
  if (state.apiKey) {
    el.btnApiSettings.classList.add('ai-ready');
    el.apiStatusLabel.textContent = 'GEMINI AI';
  } else {
    el.btnApiSettings.classList.remove('ai-ready');
    el.apiStatusLabel.textContent = 'DEMO MODE';
  }
}

function bindEvents() {
  audio.onBeatUpdate = (beat) => {
    state.currentBeat = beat;
    const bpb = state.arrangement?.beatsPerBar || 4;
    const bar = Math.floor(beat / bpb) + 1;
    const beatInBar = Math.floor(beat % bpb) + 1;
    el.lcdPosition.textContent = `${String(bar).padStart(2, '0')} : ${beatInBar}`;
    if (state.activeView === 'pianoroll') drawPianoRoll();
  };

  audio.onStop = () => {
    el.btnPlay.classList.remove('active');
    el.btnPlay.textContent = '▶ 再生';
  };

  el.btnPlay.onclick = () => {
    if (audio.isPlaying) {
      audio.stop(false);
    } else {
      el.btnPlay.classList.add('active');
      el.btnPlay.textContent = '❚❚ 一時停止';
      audio.play(state.currentBeat >= (state.arrangement?.totalBeats || 0) ? 0 : state.currentBeat);
    }
  };

  el.btnStop.onclick = () => audio.stop(true);

  el.btnLoop.onclick = () => {
    audio.loop = !audio.loop;
    el.btnLoop.classList.toggle('active', audio.loop);
  };

  el.inputBpm.onchange = () => {
    const val = Math.max(40, Math.min(240, Number(el.inputBpm.value) || 120));
    state.bpm = val;
    el.inputBpm.value = val;
    if (state.arrangement) state.arrangement.bpm = val;
  };

  el.btnTranspose.onclick = () => {
    state.transposed = !state.transposed;
    el.btnTranspose.classList.toggle('active', state.transposed);
    el.btnTranspose.textContent = state.transposed ? '移調譜 ON' : '実音 (C)';
    renderStage();
  };

  el.selectEnsemble.onchange = () => {
    const preset = ENSEMBLE_PRESETS.find(e => e.id === el.selectEnsemble.value);
    if (preset) {
      state.parts = preset.parts.map(p => ({ ...p }));
      state.swapInterval = preset.defaultSwapInterval || 0;
      el.selectRoleSwap.value = String(state.swapInterval);
      renderPartsList();
      runGenerate();
    }
  };

  el.btnAddPart.onclick = () => {
    state.parts.push({ instrumentId: 'tenor_sax', label: 'テナーサックス', role: 'harmony' });
    renderPartsList();
  };

  el.btnGenerate.onclick = () => {
    audio.stop(true);
    runGenerate();
  };

  el.btnRefine.onclick = () => {
    audio.stop(true);
    runGenerate(el.inputRefine.value);
  };

  el.tabPianoRoll.onclick = () => {
    state.activeView = 'pianoroll';
    el.tabPianoRoll.classList.add('active');
    el.tabScore.classList.remove('active');
    renderStage();
  };

  el.tabScore.onclick = () => {
    state.activeView = 'score';
    el.tabScore.classList.add('active');
    el.tabPianoRoll.classList.remove('active');
    renderStage();
  };

  // PDF / MIDI / MusicXML（ピアノ譜含む）インポート -> リードシート変換
  el.fileImport.onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    audio.stop(true);
    el.engineNote.textContent = `「${file.name}」を解析中...`;
    try {
      let ls;
      if (/\.pdf$/i.test(file.name)) {
        const buf = await file.arrayBuffer();
        ls = await parsePdfToLeadSheet(buf, file.name, {
          apiKey: state.apiKey,
          model: state.apiModel
        });
      } else if (/\.(mid|midi)$/i.test(file.name)) {
        const buf = await file.arrayBuffer();
        ls = parseMidiToLeadSheet(buf, file.name);
      } else {
        const text = await file.text();
        ls = parseMusicXmlToLeadSheet(text, file.name);
      }
      state.title = ls.title;
      state.bpm = ls.bpm;
      state.key = ls.key;
      el.inputBpm.value = ls.bpm;
      el.lcdKey.textContent = ls.key;
      el.inputChords.value = ls.chordsText;
      el.inputMelody.value = ls.melodyText;
      await runGenerate();
      if (ls.parseNote) {
        el.engineNote.textContent = `${ls.parseNote} / ${el.engineNote.textContent}`;
      }
    } catch (err) {
      alert(`読み込みエラー: ${err.message}`);
    } finally {
      e.target.value = '';
    }
  };

  // エクスポート
  el.btnExportXml.onclick = () => {
    if (!state.arrangement) return;
    const xml = exportToMusicXML(state.arrangement, state.transposed);
    const safeName = state.arrangement.title.replace(/[^\w\-]+/g, '_');
    triggerDownload(xml, `${safeName}_wind.musicxml`, 'application/vnd.recordare.musicxml+xml');
  };

  el.btnExportMidi.onclick = () => {
    if (!state.arrangement) return;
    const bytes = exportToMidiBytes(state.arrangement);
    const safeName = state.arrangement.title.replace(/[^\w\-]+/g, '_');
    triggerDownload(bytes, `${safeName}_wind.mid`, 'audio/midi');
  };

  // API設定モーダル
  el.btnApiSettings.onclick = () => {
    el.inputApiKey.value = state.apiKey;
    el.inputApiModel.value = state.apiModel;
    el.apiModal.classList.add('open');
  };
  el.btnCloseModal.onclick = () => el.apiModal.classList.remove('open');
  el.btnSaveApiKey.onclick = () => {
    state.apiKey = el.inputApiKey.value.trim();
    state.apiModel = el.inputApiModel.value.trim() || 'gemini-2.5-flash';
    localStorage.setItem(STORAGE_KEY_API, state.apiKey);
    localStorage.setItem(STORAGE_KEY_MODEL, state.apiModel);
    updateApiBadge();
    el.apiModal.classList.remove('open');
  };
  el.btnClearApiKey.onclick = () => {
    state.apiKey = '';
    localStorage.removeItem(STORAGE_KEY_API);
    el.inputApiKey.value = '';
    updateApiBadge();
    el.apiModal.classList.remove('open');
  };
}

init();

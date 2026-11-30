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
  chordsText: '',
  melodyText: '',
  importedLeadSheet: null,
  importedPdfFile: null,
  parts: ENSEMBLE_PRESETS[0].parts.map(p => ({ ...p })),
  genre: 'jazz',
  direction: 'gorgeous',
  lengthBars: 16,
  difficulty: 'intermediate',
  swapInterval: ENSEMBLE_PRESETS[0].defaultSwapInterval || 0,
  transposed: true,
  selectedScorePart: 'all',
  arrangement: null,
  currentBeat: 0,
  apiKey: localStorage.getItem(STORAGE_KEY_API) || '',
  apiModel: localStorage.getItem(STORAGE_KEY_MODEL) || 'gemini-4-hydrogen'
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
  importedFileInfo: document.getElementById('importedFileInfo'),
  importProgressWrap: document.getElementById('importProgressWrap'),
  importProgressBar: document.getElementById('importProgressBar'),

  selectEnsemble: document.getElementById('selectEnsemble'),
  partsList: document.getElementById('partsList'),
  btnAddPart: document.getElementById('btnAddPart'),

  selectGenre: document.getElementById('selectGenre'),
  selectDirection: document.getElementById('selectDirection'),
  selectLength: document.getElementById('selectLength'),
  selectDifficulty: document.getElementById('selectDifficulty'),
  selectRoleSwap: document.getElementById('selectRoleSwap'),
  btnGenerate: document.getElementById('btnGenerate'),
  btnArrangeDuo: document.getElementById('btnArrangeDuo'),
  duoResultBox: document.getElementById('duoResultBox'),
  duoStatusText: document.getElementById('duoStatusText'),
  duoAudioPlayer: document.getElementById('duoAudioPlayer'),
  duoLinks: document.getElementById('duoLinks'),

  tabScore: document.getElementById('tabScore'),
  engineNote: document.getElementById('engineNote'),
  scoreView: document.getElementById('scoreView'),

  mixerArea: document.getElementById('mixerArea'),
  inputRefine: document.getElementById('inputRefine'),
  btnRefine: document.getElementById('btnRefine'),

  apiModal: document.getElementById('apiModal'),
  inputApiKey: document.getElementById('inputApiKey'),
  selectApiModel: document.getElementById('selectApiModel'),
  inputApiModel: document.getElementById('inputApiModel'),
  apiTestResult: document.getElementById('apiTestResult'),
  btnClearApiKey: document.getElementById('btnClearApiKey'),
  btnTestApiKey: document.getElementById('btnTestApiKey'),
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
  el.engineNote.textContent = 'PDF / MIDI / MusicXML を読み込んで「AI管楽器アレンジを生成」を押してください';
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
  if (!state.apiKey || state.apiKey.trim().length <= 10) {
    el.engineNote.textContent = 'Gemini APIキーが未設定です。右上の「API未設定」からAPIキーを登録してください。';
    return;
  }

  el.btnGenerate.disabled = true;
  el.btnGenerate.textContent = '生成中...';
  el.engineNote.textContent = `Gemini API (${state.apiModel}) で管楽器アレンジを生成中...`;

  try {
    const bpm = Number(el.inputBpm.value) || state.bpm;
    const leadSheet = state.importedLeadSheet
      ? { ...state.importedLeadSheet, bpm }
      : parseLeadSheetText({
          title: state.title,
          key: state.key,
          bpm,
          timeSignature: state.timeSignature,
          chordsText: state.chordsText,
          melodyText: state.melodyText
        });

    const rawLen = el.selectLength.value;
    const lengthBars = rawLen === 'auto'
      ? (leadSheet.measures?.length || 16)
      : (Number(rawLen) || 16);

    const arr = await generateArrangement({
      leadSheet,
      parts: state.parts,
      direction: el.selectDirection.value,
      genre: el.selectGenre.value,
      lengthBars,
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
    const existingErr = el.scoreView.querySelector('.api-test-result.err');
    if (existingErr) existingErr.remove();
    const errBanner = document.createElement('div');
    errBanner.className = 'api-test-result err';
    errBanner.style.marginBottom = '10px';
    errBanner.textContent = `アレンジ生成エラー: ${err.message}`;
    el.scoreView.prepend(errBanner);
  } finally {
    el.btnGenerate.disabled = false;
    el.btnGenerate.textContent = '✦ AI管楽器アレンジを生成';
  }
}

let osmdInstance = null;
let scoreRenderToken = 0;

function renderStage() {
  if (!state.arrangement && !state.importedLeadSheet) return;
  renderScore();
}

/**
 * パート別スコア（OpenSheetMusicDisplay による五線譜表示）
 */
async function renderScore() {
  const arr = state.arrangement;
  if (!arr && !state.importedLeadSheet) return;

  if (state.selectedScorePart === 'leadsheet' && !state.importedLeadSheet) {
    state.selectedScorePart = 'all';
  } else if (state.selectedScorePart !== 'all' && state.selectedScorePart !== 'leadsheet') {
    const idx = Number(state.selectedScorePart);
    if (!arr || Number.isNaN(idx) || !arr.tracks[idx]) {
      state.selectedScorePart = arr ? 'all' : 'leadsheet';
    }
  }

  el.scoreView.innerHTML = '';

  const toolbar = document.createElement('div');
  toolbar.className = 'score-toolbar';

  const makeBtn = (value, label, color = null) => {
    const btn = document.createElement('button');
    btn.className = `score-part-btn${state.selectedScorePart === value ? ' active' : ''}`;
    if (color) {
      const dot = document.createElement('span');
      dot.className = 'score-part-dot';
      dot.style.background = color;
      btn.appendChild(dot);
    }
    btn.appendChild(document.createTextNode(label));
    btn.onclick = () => {
      state.selectedScorePart = value;
      renderScore();
    };
    return btn;
  };

  if (state.importedLeadSheet) {
    toolbar.appendChild(makeBtn('leadsheet', '原曲リードシート', '#fbbf24'));
  }
  if (arr) {
    toolbar.appendChild(makeBtn('all', '総譜 (全パート)'));
    arr.tracks.forEach((track, idx) => {
      const inst = INSTRUMENTS[track.instrumentId] || INSTRUMENTS.trumpet;
      const keyInfo = state.transposed ? inst.keyLabel : 'C';
      toolbar.appendChild(makeBtn(String(idx), `${track.label} (${keyInfo})`, track.color));
    });
  }
  el.scoreView.appendChild(toolbar);

  const buildLeadSheetArrangement = (ls) => {
    const bpb = ls.beatsPerBar || 4;
    const notes = [];
    ls.measures.forEach((m, mIdx) => {
      const barStart = mIdx * bpb;
      for (const n of m.notes) {
        if (n.midi === null || n.midi === undefined) continue;
        notes.push({
          midi: n.midi,
          startBeat: barStart + (n.startBeat || 0),
          duration: n.duration || 1
        });
      }
    });
    return {
      title: `${ls.title} (原曲リードシート)`,
      bpm: ls.bpm || 120,
      beatsPerBar: bpb,
      totalBars: ls.measures.length,
      chords: ls.measures.map(m => m.chord),
      tracks: [{
        instrumentId: 'flute',
        label: '原曲リードシート',
        color: '#fbbf24',
        notes
      }]
    };
  };

  const OSMD = window.opensheetmusicdisplay?.OpenSheetMusicDisplay;
  if (!OSMD) {
    const fallbackWrap = document.createElement('div');
    const fallbackArr = state.selectedScorePart === 'leadsheet' && state.importedLeadSheet
      ? buildLeadSheetArrangement(state.importedLeadSheet)
      : arr;
    fallbackWrap.innerHTML = buildScoreTableHtml(fallbackArr);
    el.scoreView.appendChild(fallbackWrap);
    return;
  }

  const paper = document.createElement('div');
  paper.className = 'score-sheet-paper';
  paper.innerHTML = '<div class="score-loading">五線譜を生成中...</div>';
  el.scoreView.appendChild(paper);

  const token = ++scoreRenderToken;
  const isLeadSheet = state.selectedScorePart === 'leadsheet' && state.importedLeadSheet;
  let xml;
  if (isLeadSheet && state.importedLeadSheet.rawMusicXml) {
    xml = state.importedLeadSheet.rawMusicXml;
  } else {
    const targetArr = isLeadSheet
      ? buildLeadSheetArrangement(state.importedLeadSheet)
      : (state.selectedScorePart === 'all'
        ? arr
        : { ...arr, tracks: [arr.tracks[Number(state.selectedScorePart)]] });
    xml = exportToMusicXML(targetArr, isLeadSheet ? false : state.transposed);
  }

  try {
    paper.innerHTML = '';
    osmdInstance = new OSMD(paper, {
      autoResize: true,
      backend: 'svg',
      drawTitle: true,
      drawPartNames: true,
      drawMeasureNumbers: true,
      drawingParameters: 'compacttight'
    });
    osmdInstance.Zoom = 0.85;
    await osmdInstance.load(xml);
    if (token !== scoreRenderToken) return;
    osmdInstance.render();
  } catch (err) {
    if (token !== scoreRenderToken) return;
    paper.innerHTML = `<div class="score-loading">五線譜の描画に失敗しました: ${err.message}</div>` + buildScoreTableHtml(arr);
  }
}

/**
 * フォールバック用：パート別スコア（記譜音）テーブル HTML 生成
 */
function buildScoreTableHtml(arr) {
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
  return html;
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
    el.apiStatusLabel.textContent = 'API未設定';
  }
}

function bindEvents() {
  audio.onBeatUpdate = (beat) => {
    state.currentBeat = beat;
    const bpb = state.arrangement?.beatsPerBar || 4;
    const bar = Math.floor(beat / bpb) + 1;
    const beatInBar = Math.floor(beat % bpb) + 1;
    el.lcdPosition.textContent = `${String(bar).padStart(2, '0')} : ${beatInBar}`;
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
      if (state.selectedScorePart === 'leadsheet') state.selectedScorePart = 'all';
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
    if (state.selectedScorePart === 'leadsheet') state.selectedScorePart = 'all';
    runGenerate();
  };

  el.btnRefine.onclick = () => {
    audio.stop(true);
    if (state.selectedScorePart === 'leadsheet') state.selectedScorePart = 'all';
    runGenerate(el.inputRefine.value);
  };

  let hideProgressTimer = null;
  const setImportProgress = (percent, message = '') => {
    if (hideProgressTimer) {
      clearTimeout(hideProgressTimer);
      hideProgressTimer = null;
    }
    el.importProgressWrap.style.display = 'block';
    el.importProgressBar.style.width = `${Math.max(0, Math.min(100, percent))}%`;
    if (message) el.importedFileInfo.textContent = message;
  };

  // PDF / MIDI / MusicXML（ピアノ譜含む）インポート -> リードシート変換
  el.fileImport.onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    audio.stop(true);
    el.engineNote.textContent = `「${file.name}」を解析中...`;
    el.importedFileInfo.title = file.name;
    el.importedFileInfo.classList.remove('loaded');
    setImportProgress(5, `読み込み中: ${file.name}`);
    try {
      let ls;
      if (/\.pdf$/i.test(file.name)) {
        state.importedPdfFile = file;
        const buf = await file.arrayBuffer();
        ls = await parsePdfToLeadSheet(buf, file.name, {
          apiKey: state.apiKey,
          model: state.apiModel,
          onProgress: (pct, msg) => setImportProgress(pct, `${file.name}: ${msg}`)
        });
      } else if (/\.(mid|midi)$/i.test(file.name)) {
        setImportProgress(35, `${file.name}: MIDIを解析中...`);
        const buf = await file.arrayBuffer();
        ls = parseMidiToLeadSheet(buf, file.name);
      } else {
        setImportProgress(35, `${file.name}: MusicXMLを解析中...`);
        const text = await file.text();
        ls = parseMusicXmlToLeadSheet(text, file.name);
      }
      state.title = ls.title;
      state.bpm = ls.bpm;
      state.key = ls.key;
      state.timeSignature = ls.timeSignature || '4/4';
      state.importedLeadSheet = ls;
      state.selectedScorePart = 'leadsheet';
      el.selectLength.value = 'auto';
      el.inputBpm.value = ls.bpm;
      el.lcdKey.textContent = ls.key;
      state.chordsText = ls.chordsText || '';
      state.melodyText = ls.melodyText || '';
      const noteCount = ls.measures.reduce((sum, m) => sum + m.notes.filter(n => n.midi !== null).length, 0);
      const summary = `${ls.measures.length}小節 / メロディ${noteCount}音`;
      setImportProgress(80, `リードシート描画・アレンジ生成中...`);
      renderScore();
      await runGenerate();
      setImportProgress(100, `読込済: ${file.name} (${summary})`);
      el.importedFileInfo.title = `${file.name} (${summary})`;
      el.importedFileInfo.classList.add('loaded');
      el.engineNote.textContent = ls.parseNote
        ? `${ls.parseNote} (${summary}) / ${el.engineNote.textContent}`
        : `${summary} / ${el.engineNote.textContent}`;
      hideProgressTimer = setTimeout(() => {
        el.importProgressWrap.style.display = 'none';
      }, 1200);
    } catch (err) {
      el.importProgressWrap.style.display = 'none';
      el.importedFileInfo.textContent = `読込失敗: ${file.name}`;
      el.importedFileInfo.classList.remove('loaded');
      alert(`読み込みエラー: ${err.message}`);
    } finally {
      e.target.value = '';
    }
  };

  // エクスポート
  el.btnArrangeDuo.onclick = async () => {
    if (!state.importedPdfFile) {
      alert('先に「1. リードシート / 楽譜入力」から PDF ファイルを読み込んでください。');
      return;
    }

    const diffMap = {
      beginner: 'star1',
      easy: 'star2',
      intermediate: 'star2',
      advanced: 'star4',
      expert: 'star5',
    };
    const level = diffMap[el.selectDifficulty.value] || 'star2';
    const genreLabel = el.selectGenre.options[el.selectGenre.selectedIndex]?.text || 'クラシック・室内楽風';
    const dirLabel = el.selectDirection.options[el.selectDirection.selectedIndex]?.text || '';
    const swapVal = Number(el.selectRoleSwap.value || 0);
    const role = swapVal > 0 ? '掛け合い多め（コール＆レスポンス、合いの手）' : '1st主旋律 ＋ 2ndハモリ・対旋律中心';

    el.btnArrangeDuo.disabled = true;
    el.btnArrangeDuo.textContent = '🎼 2管アレンジ生成中（MuseScore / MP3出力）...';
    el.duoResultBox.style.display = 'block';
    el.duoStatusText.textContent = `Antigravity (agy) と MuseScore 4 で生成しています... (${state.importedPdfFile.name})`;
    el.duoAudioPlayer.style.display = 'none';
    el.duoLinks.innerHTML = '';

    try {
      const buf = await state.importedPdfFile.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
      const pdfBase64 = btoa(binary);

      const res = await fetch('/api/arrange-duo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: state.importedPdfFile.name,
          pdf_base64: pdfBase64,
          style: dirLabel ? `${genreLabel}（${dirLabel}）` : genreLabel,
          level,
          role,
          structure: '短いイントロ・エンディングを追加',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

      el.duoStatusText.textContent = '✓ 2管アレンジ（PDF / MP3 / MuseScore）の生成が完了しました';
      const files = data.files || {};
      if (files['score.mp3']) {
        el.duoAudioPlayer.src = files['score.mp3'];
        el.duoAudioPlayer.style.display = 'block';
      }

      const labels = [
        ['score.pdf', 'スコアPDF'],
        ['flute1.pdf', 'Flute 1 PDF'],
        ['flute2.pdf', 'Flute 2 PDF'],
        ['score.mscz', 'MuseScore (.mscz)'],
        ['score.mp3', 'MP3ダウンロード'],
        ['score.musicxml', 'MusicXML'],
      ];
      for (const [key, label] of labels) {
        if (!files[key]) continue;
        const a = document.createElement('a');
        a.href = files[key];
        a.target = '_blank';
        a.download = '';
        a.className = 'btn btn-sm';
        a.textContent = label;
        el.duoLinks.appendChild(a);
      }
    } catch (err) {
      el.duoStatusText.textContent = `エラー: ${err.message}`;
    } finally {
      el.btnArrangeDuo.disabled = false;
      el.btnArrangeDuo.textContent = '🎼 2管アレンジ生成（PDF / MP3出力）';
    }
  };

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
  el.selectApiModel.onchange = () => {
    const isCustom = el.selectApiModel.value === '__custom__';
    el.inputApiModel.style.display = isCustom ? 'block' : 'none';
    if (isCustom && !el.inputApiModel.value) {
      el.inputApiModel.focus();
    }
  };
  el.btnApiSettings.onclick = () => {
    el.inputApiKey.value = state.apiKey;
    el.apiTestResult.style.display = 'none';
    const hasOption = Array.from(el.selectApiModel.options).some(o => o.value === state.apiModel && o.value !== '__custom__');
    if (hasOption) {
      el.selectApiModel.value = state.apiModel;
      el.inputApiModel.style.display = 'none';
    } else {
      el.selectApiModel.value = '__custom__';
      el.inputApiModel.value = state.apiModel;
      el.inputApiModel.style.display = 'block';
    }
    el.apiModal.classList.add('open');
  };
  el.btnTestApiKey.onclick = async () => {
    const key = el.inputApiKey.value.trim();
    const selected = el.selectApiModel.value;
    const model = (selected === '__custom__' ? el.inputApiModel.value.trim() : selected) || 'gemini-4-hydrogen';
    el.apiTestResult.style.display = 'block';
    if (!key) {
      el.apiTestResult.className = 'api-test-result err';
      el.apiTestResult.textContent = '✗ Gemini API Key を入力してください。';
      return;
    }
    el.btnTestApiKey.disabled = true;
    el.apiTestResult.className = 'api-test-result';
    el.apiTestResult.textContent = `${model} に接続テスト中...`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: 'Reply with OK.' }] }],
          generationConfig: { maxOutputTokens: 8, temperature: 0 }
        })
      });
      if (res.ok) {
        el.apiTestResult.className = 'api-test-result ok';
        el.apiTestResult.textContent = `✓ 接続成功: ${model} は利用可能です。`;
      } else {
        const data = await res.json().catch(() => ({}));
        const msg = data?.error?.message || `HTTP ${res.status}`;
        el.apiTestResult.className = 'api-test-result err';
        el.apiTestResult.textContent = `✗ エラー (HTTP ${res.status}): ${msg}`;
      }
    } catch (err) {
      el.apiTestResult.className = 'api-test-result err';
      el.apiTestResult.textContent = `✗ 接続エラー: ${err.name === 'AbortError' ? 'タイムアウト (15秒)' : err.message}`;
    } finally {
      clearTimeout(timer);
      el.btnTestApiKey.disabled = false;
    }
  };
  el.btnCloseModal.onclick = () => el.apiModal.classList.remove('open');
  el.btnSaveApiKey.onclick = () => {
    state.apiKey = el.inputApiKey.value.trim();
    const selected = el.selectApiModel.value;
    state.apiModel = (selected === '__custom__' ? el.inputApiModel.value.trim() : selected) || 'gemini-4-hydrogen';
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

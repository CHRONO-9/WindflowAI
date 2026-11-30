const el = {
  dropzone: document.getElementById('dropzone'),
  pdfInput: document.getElementById('pdfInput'),
  selectedFileName: document.getElementById('selectedFileName'),
  selectEnsembleSize: document.getElementById('selectEnsembleSize'),
  selectStyle: document.getElementById('selectStyle'),
  selectLevel: document.getElementById('selectLevel'),
  selectRole: document.getElementById('selectRole'),
  selectStructure: document.getElementById('selectStructure'),
  inputStructureNote: document.getElementById('inputStructureNote'),
  selectTranspose: document.getElementById('selectTranspose'),
  selectTempo: document.getElementById('selectTempo'),
  inputBpm: document.getElementById('inputBpm'),
  selectChords: document.getElementById('selectChords'),
  selectArticulation: document.getElementById('selectArticulation'),
  btnGenerateDuo: document.getElementById('btnGenerateDuo'),
  progressWrap: document.getElementById('progressWrap'),
  progressFill: document.getElementById('progressFill'),
  progressStage: document.getElementById('progressStage'),
  progressPercent: document.getElementById('progressPercent'),
  progressStatus: document.getElementById('progressStatus'),
  historyList: document.getElementById('historyList'),
  btnRefreshHistory: document.getElementById('btnRefreshHistory'),
  resultTitle: document.getElementById('resultTitle'),
  pdfTabs: document.getElementById('pdfTabs'),
  audioBar: document.getElementById('audioBar'),
  audioPlayer: document.getElementById('audioPlayer'),
  btnMakeVideo: document.getElementById('btnMakeVideo'),
  downloadRow: document.getElementById('downloadRow'),
  emptyState: document.getElementById('emptyState'),
  pdfFrame: document.getElementById('pdfFrame'),
  videoFrame: document.getElementById('videoFrame'),
  summaryBox: document.getElementById('summaryBox'),
  summaryText: document.getElementById('summaryText'),
  summaryDownloadLink: document.getElementById('summaryDownloadLink'),
};

let selectedPdfFile = null;
let currentFiles = {};
let currentArrangementName = '';
let currentPartNames = {};
let currentStyle = '';
let leadSheetObjectUrl = null;

const ROLE_OPTIONS_BY_ENSEMBLE = {
  '2': [
    '掛け合い多め（Flute 1とFlute 2のコール＆レスポンス）',
    'Flute 1 主旋律 ＋ Flute 2 ハモリ・対旋律',
    'セクションごとに主旋律を交代（Flute 1 ⇄ Flute 2）',
  ],
  '3': [
    'Flute 1 主旋律 ＋ Flute 2–3 ハモリ・バス支え',
    '掛け合い多め（3管でのコール＆レスポンス・リレー）',
    'セクションごとに主旋律をローテーション',
  ],
  '4': [
    'Flute 1 主旋律 ＋ 下声部（Flute 2–4）和声・バス支え',
    '掛け合い多め（4管での対話・メロディリレー）',
    'セクションごとに主旋律を交代（Flute 1 / 2 中心）',
  ],
  '5': [
    'Flute 1 主旋律 ＋ 下声部（Flute 2–5）厚い和音・リズム支え',
    '掛け合い多め（5管での対話・セクション別アンサンブル）',
    'セクションごとに主旋律を交代・ユニゾン強調',
  ],
  'flute_alto': [
    'Flute 主旋律 ＋ Alto Flute 温かい中低音ハモリ・対旋律',
    '掛け合い重視（Flute と Alto Flute の対話・交代）',
    'Alto Flute 主旋律多め（中低音の歌心を活かす）',
  ],
  'flute_bass': [
    'Flute 主旋律 ＋ Bass Flute ベースライン・分散和音支え',
    '掛け合い重視（Flute と Bass Flute の掛け合い）',
    'Bass Flute が対旋律・一部メロディも担当',
  ],
  'flute_alto_bass': [
    '王道3声（Flute 主旋律 ＋ Alto ハモリ ＋ Bass ベース支え）',
    '掛け合い多め（3管でのリレー・対話）',
    'Alto Flute も主旋律を担当（主旋律交代あり）',
  ],
  'flute2_alto_bass': [
    '王道四重奏（Flute 1–2 主旋律/ハモリ ＋ Alto 内声 ＋ Bass 低音）',
    '掛け合い重視（上2声と Alto/Bass の対話・リレー）',
    'セクションごとに主旋律を交代（Flute 1 / 2 / Alto）',
  ],
};

const STRUCTURE_OPTIONS_BY_ENSEMBLE = {
  '2': [
    '短いイントロ・エンディングを追加（2管の掛け合い導入＆終止）',
    'カデンツァ風の短い掛け合いソロを追加',
    '後半でオクターブ上げ・ユニゾン強調の盛り上げ',
    'リードシート通り（リピート・1/2番カッコ準拠）',
    'リピートを展開した通し譜面（ストレート譜）',
  ],
  '3': [
    '静かな少人数（1〜2管）導入 → サビで全管合流',
    '短いイントロ ＋ 最後のサビで転調（半音/全音上げ）＋ エンディング',
    '中間に各パートが順番に目立つ間奏（リレー）を追加',
    'リードシート通り（リピート・1/2番カッコ準拠）',
    'リピートを展開した通し譜面（アンサンブル練習用）',
  ],
  '4': [
    '静かな少人数（1〜2管）導入 → サビで全管合流',
    '短いイントロ ＋ 最後のサビで転調（半音/全音上げ）＋ エンディング',
    '中間に各パートが順番に目立つ間奏（リレー）を追加',
    'リードシート通り（リピート・1/2番カッコ準拠）',
    'リピートを展開した通し譜面（アンサンブル練習用）',
  ],
  '5': [
    '静かな少人数（1〜2管）導入 → サビで全管合流',
    '短いイントロ ＋ 最後のサビで転調（半音/全音上げ）＋ エンディング',
    '中間に各パートが順番に目立つ間奏（リレー）を追加',
    'リードシート通り（リピート・1/2番カッコ準拠）',
    'リピートを展開した通し譜面（アンサンブル練習用）',
  ],
  'flute_alto': [
    'Alto Flute の温かいソロ導入 → Flute 合流 ＋ 静かなエンディング',
    '後半で Flute が1オクターブ上がり、Alto が対旋律で広がる',
    '短いイントロ・エンディングを追加',
    'リードシート通り（リピート・1/2番カッコ準拠）',
  ],
  'flute_bass': [
    'Bass Flute の低音パターン導入 → Flute メロディ合流',
    '中間に Bass Flute の短いソロ間奏を追加',
    '短いイントロ・エンディングを追加',
    'リードシート通り（リピート・1/2番カッコ準拠）',
  ],
  'flute_alto_bass': [
    'Bass → Alto → Flute の順に重なる導入 ＋ 余韻のあるエンディング',
    '中間に Alto / Bass Flute の見せ場（間奏）を追加',
    '短いイントロ ＋ 最後のサビで転調/盛り上げ ＋ エンディング',
    'リードシート通り（リピート・1/2番カッコ準拠）',
  ],
  'flute2_alto_bass': [
    'Alto & Bass の温かい導入 → Flute 1–2 合流のカルテット構成',
    '1回目は2〜3管で静かに → 2回目で4管フル合流',
    '短いイントロ ＋ 最後のサビで転調（半音/全音上げ）＋ エンディング',
    '中間に4声の掛け合い間奏を追加',
    'リードシート通り（リピート・1/2番カッコ準拠）',
  ],
};

function updateEnsembleDependentOptions() {
  const key = el.selectEnsembleSize.value || '2';

  const roleOpts = ROLE_OPTIONS_BY_ENSEMBLE[key] || ROLE_OPTIONS_BY_ENSEMBLE['2'];
  el.selectRole.innerHTML = '';
  for (const text of roleOpts) {
    const opt = document.createElement('option');
    opt.value = text;
    opt.textContent = text;
    el.selectRole.appendChild(opt);
  }

  const structOpts = STRUCTURE_OPTIONS_BY_ENSEMBLE[key] || STRUCTURE_OPTIONS_BY_ENSEMBLE['2'];
  el.selectStructure.innerHTML = '';
  for (const text of structOpts) {
    const opt = document.createElement('option');
    opt.value = text;
    opt.textContent = text;
    el.selectStructure.appendChild(opt);
  }
}

function setSelectedFile(file) {
  if (!file || !/\.(pdf|musicxml|xml|mxl)$/i.test(file.name)) {
    el.progressStatus.className = 'progress-status error';
    el.progressStatus.textContent = 'PDF または MusicXML（.pdf, .musicxml, .xml, .mxl）を選択してください。';
    return;
  }
  selectedPdfFile = file;
  const kb = Math.round(file.size / 1024);
  el.selectedFileName.textContent = `選択中: ${file.name} (${kb} KB)`;
  el.progressStatus.className = 'progress-status';
  el.progressStatus.textContent = '';

  if (leadSheetObjectUrl) {
    URL.revokeObjectURL(leadSheetObjectUrl);
    leadSheetObjectUrl = null;
  }
  el.audioPlayer.pause();
  el.videoFrame.pause();
  el.audioBar.style.display = 'none';
  el.downloadRow.style.display = 'none';
  el.videoFrame.style.display = 'none';
  el.summaryBox.style.display = 'none';
  currentFiles = {};

  if (/\.pdf$/i.test(file.name)) {
    leadSheetObjectUrl = URL.createObjectURL(file);
    currentFiles['leadsheet.pdf'] = leadSheetObjectUrl;
    el.resultTitle.textContent = `プレビュー：リードシート（${file.name}）`;
    el.emptyState.style.display = 'none';
    el.pdfTabs.style.display = 'flex';
    selectPdfTab('leadsheet.pdf');
  } else {
    el.pdfTabs.style.display = 'none';
    el.pdfFrame.style.display = 'none';
    el.emptyState.style.display = 'grid';
    el.resultTitle.textContent = `選択中：${file.name}`;
    el.emptyState.innerHTML = `<div><strong>${file.name}</strong>（${kb} KB）を読み込みました。<br />左側の設定を確認して <strong>「🎼 アレンジ生成（PDF / MP3出力）」</strong> をクリックしてください。</div>`;
  }
}

function showResult(title, files, initialPdfKey = 'score.pdf', partNames = {}, summaryText = '', styleVal = '') {
  currentArrangementName = title;
  currentFiles = files || {};
  currentPartNames = partNames || {};
  currentStyle = styleVal || el.selectStyle.value || '';
  const pNames = currentPartNames;
  el.resultTitle.textContent = `プレビュー・ダウンロード：${title}`;
  el.emptyState.style.display = 'none';

  if (currentFiles['score.mp3']) {
    el.audioPlayer.src = `${currentFiles['score.mp3']}?t=${Date.now()}`;
    el.audioBar.style.display = 'flex';
    el.btnMakeVideo.style.display = 'inline-flex';
  } else {
    el.audioBar.style.display = 'none';
  }

  const downloadItems = [
    ['score.pdf', '📄 スコア PDF'],
    ['flute1.pdf', `📄 ${pNames['flute1.pdf'] || 'Flute 1'} PDF`],
    ['flute2.pdf', `📄 ${pNames['flute2.pdf'] || 'Flute 2'} PDF`],
    ['flute3.pdf', `📄 ${pNames['flute3.pdf'] || 'Flute 3'} PDF`],
    ['flute4.pdf', `📄 ${pNames['flute4.pdf'] || 'Flute 4'} PDF`],
    ['flute5.pdf', `📄 ${pNames['flute5.pdf'] || 'Flute 5'} PDF`],
    ['score.mscz', '🎵 MuseScore (.mscz)'],
    ['score.mp3', '🔊 MP3ダウンロード'],
    ['score.mp4', '🎬 MV動画 (MP4)'],
    ['score.musicxml', '🎼 MusicXML'],
  ];
  el.downloadRow.innerHTML = '';
  for (const [key, label] of downloadItems) {
    if (!currentFiles[key]) continue;
    const a = document.createElement('a');
    a.href = currentFiles[key];
    a.download = '';
    a.target = '_blank';
    a.className = 'btn btn-sm';
    a.textContent = label;
    el.downloadRow.appendChild(a);
  }
  el.downloadRow.style.display = el.downloadRow.children.length ? 'flex' : 'none';

  const hasPreview = currentFiles['leadsheet.pdf'] || currentFiles['score.pdf'] || currentFiles['flute1.pdf'] || currentFiles['flute2.pdf'] || currentFiles['score.mp4'];
  if (hasPreview) {
    el.pdfTabs.style.display = 'flex';
    el.pdfTabs.querySelectorAll('.btn-tab').forEach(btn => {
      const k = btn.dataset.key;
      if (k && k !== 'score.pdf' && k !== 'score.mp4' && k !== 'leadsheet.pdf') {
        btn.textContent = pNames[k] || k.replace('.pdf', '').replace('flute', 'Flute ');
      }
    });
    const firstKey = currentFiles[initialPdfKey]
      ? initialPdfKey
      : (currentFiles['score.pdf'] ? 'score.pdf' : (currentFiles['flute1.pdf'] ? 'flute1.pdf' : 'score.mp4'));
    selectPdfTab(firstKey);
  } else {
    el.pdfTabs.style.display = 'none';
    el.pdfFrame.style.display = 'none';
    el.videoFrame.style.display = 'none';
  }

  if (summaryText) {
    el.summaryText.textContent = summaryText;
    el.summaryBox.style.display = 'block';
    if (currentFiles['summary.txt']) {
      el.summaryDownloadLink.href = currentFiles['summary.txt'];
      el.summaryDownloadLink.style.display = 'inline';
    } else {
      el.summaryDownloadLink.style.display = 'none';
    }
  } else {
    el.summaryBox.style.display = 'none';
  }
}

function selectPdfTab(key) {
  const buttons = el.pdfTabs.querySelectorAll('.btn-tab');
  buttons.forEach(btn => {
    const k = btn.dataset.key;
    btn.style.display = currentFiles[k] ? 'inline-flex' : 'none';
    btn.classList.toggle('active', k === key);
  });
  if (key === 'score.mp4' && currentFiles[key]) {
    el.pdfFrame.style.display = 'none';
    el.videoFrame.src = `${currentFiles[key]}?t=${Date.now()}`;
    el.videoFrame.style.display = 'block';
  } else if (currentFiles[key]) {
    el.videoFrame.pause();
    el.videoFrame.style.display = 'none';
    const url = currentFiles[key];
    el.pdfFrame.src = url.startsWith('blob:') ? url : `${url}?t=${Date.now()}`;
    el.pdfFrame.style.display = 'block';
  }
}

async function loadHistory() {
  try {
    const res = await fetch('/api/arrangements');
    const data = await res.json();
    const items = data.arrangements || [];
    el.historyList.innerHTML = '';
    if (!items.length) {
      el.historyList.innerHTML = '<div style="font-size:12px; color:var(--muted);">まだ生成されたアレンジはありません</div>';
      return;
    }
    for (const item of items) {
      const div = document.createElement('div');
      div.className = 'history-item';
      div.style.flexDirection = 'column';
      div.style.alignItems = 'stretch';
      div.style.gap = '6px';
      div.style.cursor = 'default';

      const topRow = document.createElement('div');
      topRow.style.display = 'flex';
      topRow.style.justifyContent = 'space-between';
      topRow.style.alignItems = 'center';
      topRow.style.gap = '8px';

      const nameSpan = document.createElement('span');
      nameSpan.textContent = item.name;
      nameSpan.style.fontWeight = '600';
      nameSpan.style.overflow = 'hidden';
      nameSpan.style.textOverflow = 'ellipsis';

      const delBtn = document.createElement('button');
      delBtn.className = 'btn btn-sm';
      delBtn.textContent = '削除';
      delBtn.style.padding = '2px 8px';
      delBtn.style.fontSize = '11px';
      delBtn.onclick = async () => {
        if (!confirm(`「${item.name}」を削除しますか？`)) return;
        await fetch(`/api/arrangements/${encodeURIComponent(item.name)}`, { method: 'DELETE' });
        loadHistory();
      };

      topRow.appendChild(nameSpan);
      topRow.appendChild(delBtn);

      const btnRow = document.createElement('div');
      btnRow.style.display = 'flex';
      btnRow.style.flexWrap = 'wrap';
      btnRow.style.gap = '4px';

      const pNames = item.part_names || {};
      const partChoices = [
        ['score.pdf', 'スコア'],
        ['flute1.pdf', pNames['flute1.pdf'] || 'Flute 1'],
        ['flute2.pdf', pNames['flute2.pdf'] || 'Flute 2'],
        ['flute3.pdf', pNames['flute3.pdf'] || 'Flute 3'],
        ['flute4.pdf', pNames['flute4.pdf'] || 'Flute 4'],
        ['flute5.pdf', pNames['flute5.pdf'] || 'Flute 5'],
      ];
      for (const [key, label] of partChoices) {
        if (!item.files[key]) continue;
        const b = document.createElement('button');
        b.className = 'btn btn-sm';
        b.style.padding = '3px 8px';
        b.style.fontSize = '11px';
        b.textContent = label;
        b.onclick = () => showResult(item.name, item.files, key, pNames, item.summary_text || '', item.style || '');
        btnRow.appendChild(b);
      }

      div.appendChild(topRow);
      div.appendChild(btnRow);
      el.historyList.appendChild(div);
    }
  } catch {
    el.historyList.innerHTML = '<div style="font-size:12px; color:var(--err);">一覧の取得に失敗しました</div>';
  }
}

el.pdfInput.onchange = (e) => setSelectedFile(e.target.files?.[0]);

el.dropzone.ondragover = (e) => {
  e.preventDefault();
  el.dropzone.classList.add('dragover');
};
el.dropzone.ondragleave = () => el.dropzone.classList.remove('dragover');
el.dropzone.ondrop = (e) => {
  e.preventDefault();
  el.dropzone.classList.remove('dragover');
  setSelectedFile(e.dataTransfer?.files?.[0]);
};

el.pdfTabs.onclick = (e) => {
  const btn = e.target.closest('.btn-tab');
  if (btn && btn.dataset.key) selectPdfTab(btn.dataset.key);
};

el.btnRefreshHistory.onclick = loadHistory;

el.btnMakeVideo.onclick = async () => {
  if (!currentArrangementName || !currentFiles['score.mp3']) return;
  el.btnMakeVideo.disabled = true;
  el.btnMakeVideo.textContent = '🎬 MV生成中...';
  el.progressStatus.className = 'progress-status';
  el.progressStatus.textContent = 'AIが曲調に合わせた風景・人物・動物などのシーンを生成してMV（MP4）を作成中...（約1〜2分）';

  try {
    const res = await fetch('/api/make-video', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: currentArrangementName, style: currentStyle }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

    currentFiles['score.mp4'] = data.video;
    showResult(currentArrangementName, currentFiles, 'score.mp4', currentPartNames, el.summaryText.textContent, currentStyle);
    el.progressStatus.className = 'progress-status ok';
    el.progressStatus.textContent = '✓ ミュージックビデオ（MP4）が完成しました！';
    loadHistory();
  } catch (err) {
    el.progressStatus.className = 'progress-status error';
    el.progressStatus.textContent = `MV生成エラー: ${err.message}`;
  } finally {
    el.btnMakeVideo.disabled = false;
    el.btnMakeVideo.textContent = '🎬 MV作成 (MP4)';
  }
};

el.btnGenerateDuo.onclick = async () => {
  if (!selectedPdfFile) {
    el.progressStatus.className = 'progress-status error';
    el.progressStatus.textContent = '先に PDF または MusicXML ファイルを選択してください。';
    return;
  }

  const ensembleKey = el.selectEnsembleSize.value || '2';
  const ensembleLabel = el.selectEnsembleSize.options[el.selectEnsembleSize.selectedIndex]?.text || `${ensembleKey}管`;
  el.btnGenerateDuo.disabled = true;
  el.btnGenerateDuo.textContent = `🎼 ${ensembleLabel} 生成中...（通常2〜4分かかります）`;
  el.progressWrap.style.display = 'flex';
  el.progressFill.classList.remove('done');
  el.progressFill.style.width = '5%';
  el.progressPercent.textContent = '5%';
  el.progressStage.textContent = '入力ファイルを解析中...';
  el.progressStatus.className = 'progress-status';
  const start = Date.now();

  const updateProgressBar = () => {
    const sec = Math.floor((Date.now() - start) / 1000);
    let pct = 5;
    let stage = '入力ファイルを解析中...';
    if (sec < 20) {
      pct = 5 + Math.floor((sec / 20) * 15);
      stage = 'PDF / MusicXML を読み取り中...';
    } else if (sec < 80) {
      pct = 20 + Math.floor(((sec - 20) / 60) * 35);
      stage = `${ensembleLabel} アレンジ・MusicXMLを作成中...`;
    } else if (sec < 120) {
      pct = 55 + Math.floor(((sec - 80) / 40) * 20);
      stage = '音域チェック・楽譜データを検証中...';
    } else {
      pct = Math.min(95, 75 + Math.floor(((sec - 120) / 120) * 20));
      stage = 'MuseScore 4 で PDF・MP3 を書き出し中...';
    }
    el.progressFill.style.width = `${pct}%`;
    el.progressPercent.textContent = `${pct}%`;
    el.progressStage.textContent = stage;
    el.progressStatus.textContent = `経過時間: ${sec}秒`;
  };
  updateProgressBar();
  const timer = setInterval(updateProgressBar, 1000);

  try {
    const buf = await selectedPdfFile.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    const fileBase64 = btoa(binary);

    const noteText = (el.inputStructureNote.value || '').trim();
    const structureValue = noteText
      ? `${el.selectStructure.value}（追加メモ: ${noteText}）`
      : el.selectStructure.value;

    let tempoValue = el.selectTempo.value;
    if (tempoValue === 'custom') {
      const bpmNum = Number(el.inputBpm.value);
      tempoValue = bpmNum >= 40 && bpmNum <= 220 ? `BPM = ${bpmNum}` : '原曲準拠';
    }

    const res = await fetch('/api/arrange-duo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: selectedPdfFile.name,
        file_base64: fileBase64,
        ensemble: ensembleKey,
        style: el.selectStyle.value,
        level: el.selectLevel.value,
        role: el.selectRole.value,
        structure: structureValue,
        transpose: el.selectTranspose.value,
        tempo: tempoValue,
        chords: el.selectChords.value,
        articulation: el.selectArticulation.value,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

    clearInterval(timer);
    el.progressFill.style.width = '100%';
    el.progressFill.classList.add('done');
    el.progressPercent.textContent = '100%';
    el.progressStage.textContent = '完了';
    el.progressStatus.className = 'progress-status ok';
    el.progressStatus.textContent = '✓ 生成が完了しました！右側のプレイヤーとPDFで確認できます。';
    const resultFiles = { ...(data.files || {}) };
    if (leadSheetObjectUrl) {
      resultFiles['leadsheet.pdf'] = leadSheetObjectUrl;
    }
    showResult(
      data.name || selectedPdfFile.name.replace(/\.(pdf|musicxml|xml|mxl)$/i, ''),
      resultFiles,
      'score.pdf',
      data.part_names || {},
      data.summary_text || '',
      data.style || el.selectStyle.value,
    );
    loadHistory();
  } catch (err) {
    clearInterval(timer);
    el.progressWrap.style.display = 'none';
    el.progressStatus.className = 'progress-status error';
    el.progressStatus.textContent = `エラー: ${err.message}`;
  } finally {
    el.btnGenerateDuo.disabled = false;
    el.btnGenerateDuo.textContent = '🎼 アレンジ生成（PDF / MP3出力）';
  }
};

el.selectEnsembleSize.onchange = updateEnsembleDependentOptions;
el.selectTempo.onchange = () => {
  el.inputBpm.style.display = el.selectTempo.value === 'custom' ? 'block' : 'none';
};

updateEnsembleDependentOptions();
loadHistory();

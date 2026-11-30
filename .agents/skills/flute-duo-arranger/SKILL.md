---
name: flute-duo-arranger
description: >-
  Use this skill when the user provides a PDF lead sheet or MusicXML file and asks
  to create a multi-flute arrangement (2 to 5 flutes / フルート2管〜5管アレンジ),
  or asks to arrange a song for flutes using MuseScore 4 and MusicXML.
---

# Flute Ensemble Arranger (PDF / MusicXML to 2–5 Flutes)

PDFリードシートまたは MusicXML（`.musicxml` / `.xml` / `.mxl`）を読み取り、ユーザーへの対話ヒアリングを経て、フルート2管〜5管のアレンジを作成し、MusicXML（`.musicxml`）・MuseScore（`.mscz`）・スコアPDF・各パート譜PDF・リアルな確認用MP3を出力するワークフローです。

## 使用ツールと出力先・命名ルール

- **楽譜ソフト**: MuseScore 4（`C:\Program Files\MuseScore 4\bin\MuseScore4.exe`）
- **保存先**: 元の入力ファイルと**同じフォルダ**に保存する（ファイルパスがない場合は `arrangements/<曲名>/` に保存）。
- **ファイル名**（元のファイル名が `song.pdf` や `song.musicxml` の場合、管数を `N` = 2〜5 とする）:
  - `song_score.musicxml`（N段譜フルスコア MusicXML）
  - `song_score.mscz`（MuseScore 4 編集用プロジェクトファイル）
  - `song_score.pdf`（N段譜フルスコア PDF）
  - `song_score.mp3`（MuseScore 4 によるリアル音源 MP3）
  - `song_<楽器名>.musicxml`（各パート用 MusicXML、例：`song_Flute_1.musicxml`, `song_Alto_Flute.musicxml`, `song_Trumpet_1.musicxml`）
  - `song_<楽器名>.pdf`（各パート譜 PDF、例：`song_Flute_1.pdf`, `song_Alto_Flute.pdf`, `song_Trumpet_1.pdf`）

## 実行ステップ

### Step 1: 入力ファイル（PDF または MusicXML）の読み込みと解析

1. 拡張子に応じて入力ファイルを読み取る：
   - **PDF（`.pdf`）**: 視覚的に（必要なら `pymupdf` 等で拡大確認して）曲名・調号・拍子・テンポ・小節構成・メロディ・コードを読み取る。
   - **MusicXML（`.musicxml` / `.xml`）**: ファイル内容を直接または Python（`xml.etree.ElementTree`）で解析し、調号・拍子・テンポ・各小節の音符と `<harmony>`（コード）を正確に抽出する。
   - **圧縮MusicXML（`.mxl`）**: Python の `zipfile` モジュールで展開して中の `.musicxml` / `.xml` を読み取る。
2. 読み取った内容（曲名・調号・拍子・テンポ・小節構成・推定される雰囲気）を短いサマリーとして提示する。

### Step 2: 対話ヒアリング（`ask_question` を使用 / 非対話時はスキップ）

- **非対話・SDK/API/CLI経由の実行時**: プロンプトまたはリクエストで編成（2〜5管）・スタイル・難易度（`star1`〜`star5`）・役割分担・構成があらかじめ指定されている場合は、`ask_question` を呼ばずにそのまま Step 3 へ進むこと。
- **通常の対話実行時**: アレンジを作成する前に、必ず `ask_question` ツールを使って以下の5項目を確認する。Step 1 で推定した雰囲気に最も合う選択肢には先頭に `(Recommended)` を付けること。

1. **フルートの編成（管数・楽器構成）**
   - フルート2管（Flute 1–2）
   - フルート3管（Flute 1–3）
   - フルート4管（Flute 1–4）
   - フルート5管（Flute 1–5）
   - フルート二重奏（Flute + Alto Flute [in G]）
   - フルート二重奏（Flute + Bass Flute [8vb]）
   - フルート三重奏（Flute + Alto Flute [in G] + Bass Flute [8vb]）
   - フルート四重奏（Flute 1–2 + Alto Flute [in G] + Bass Flute [8vb]）
   - 標準ジャズ・ビッグバンド（Sax 5管 + Trumpet 4 + Trombone 4 + Guitar / Piano / Bass / Drums）
2. **曲の雰囲気・アレンジスタイル**
   - バラード・しっとり系
   - 明るいポップス系
   - ジャズ・スウィング系
   - ボサノバ・ラテン系
   - クラシック・室内楽風
   - 印象派・幻想的（ドビュッシー／ラヴェル風）
   - シネマティック・映画音楽風（叙情的・壮大）
   - バロック・対位法風（バッハ／テレマン風）
   - ケルト・アイリッシュ / 民謡風
   - 和風モダン・唱歌アレンジ風
   - カフェ・ワルツ / ミュゼット風
   - ラグタイム / コミカル・軽快風
   - サミー・ネスティコ風（ベイシー・スウィング）
   - ルイ・ベルソン風（ドライビング / ラテンジャズ）
   - ビッグバンド・バラード（エリントン / ベイシー風）
   - グレン・ミラー風（クラリネット/サックス・リード）
   - サド・ジョーンズ / メル・ルイス風（モダン・ビッグバンド）
   - ゴードン・グッドウィン風（現代ファンク・スウィング）
   - ベニー・グッドマン風（ホット・スウィング）
   - バディ・リッチ風（超高速ショーストッパー）
   - マリア・シュナイダー風（オーケストラル・ジャズ）
3. **演奏レベル・難易度の目安**
   - 初心者向け：第2オクターブを練習中の方
   - 初級〜中級者向け：第2オクターブと、その少し上の音域まで演奏できる方
   - 中級者向け：第3オクターブまで演奏でき、8分音符程度の動きに対応できる方
   - 中級〜上級者向け：第3オクターブを自由に使え、16分音符の動きにも対応できる方
   - 上級者向け：高音域や速いパッセージを含む、技術的に難しい作品を演奏できる方
4. **パート間の役割分担（選択した編成に合わせて提示）**
   - **標準2〜5管の場合**：1st主旋律＋下声部ハモリ・支え / 掛け合い・リレー多め / セクションごとに主旋律交代
   - **Flute + Alto Flute の場合**：Flute主旋律＋Alto対旋律・ハモリ / 掛け合い重視 / Alto Flute主旋律多め
   - **Flute + Bass Flute の場合**：Flute主旋律＋Bassベース・分散和音 / 掛け合い重視 / Bass Fluteも一部メロディ担当
   - **Flute + Alto + Bass（3管）/ Flute 1–2 + Alto + Bass（4管）の場合**：王道トリオ・カルテット（上声主旋律＋Alto内声＋Bass低音） / 掛け合いリレー重視 / 主旋律交代あり
5. **構成・特殊指定（選択した編成に合わせて提示 ＋ 任意メモ可）**
   - **標準2管**：掛け合いイントロ・エンディング / カデンツァ風掛け合いソロ / 後半オクターブ上げ / リードシート通り / 通し譜面
   - **標準3〜5管**：少人数導入→全管合流 / イントロ＋終盤転調＋エンディング / パート別リレー間奏 / リードシート通り / 通し譜面
   - **Flute + Alto Flute**：Altoソロ導入→Flute合流 / 後半Fluteオクターブ上げ＋Alto対旋律 / 短いイントロ・エンディング / リードシート通り
   - **Flute + Bass Flute**：Bass低音パターン導入→Flute合流 / Bassソロ間奏 / 短いイントロ・エンディング / リードシート通り
   - **Flute + Alto + Bass（3管）**：Bass→Alto→Flute順に重なる導入 / Alto・Bass見せ場間奏 / イントロ＋終盤転調 / リードシート通り
   - **Flute 2 + Alto + Bass（4管）**：Alto & Bass導入→Flute 1–2合流 / 1回目少人数→2回目4管フル合流 / イントロ＋終盤転調 / 4声掛け合い間奏 / リードシート通り
   - **標準ジャズ・ビッグバンド**：王道構成（イントロ→テーマ→ソリ→シャウトコーラス→エンディング） / ネスティコ風（3音キメ終止） / ベルソン風（疾走エンディング） / リズム隊のみ倍テンポ（ダブルタイム・フィール） / リードシート通り
6. **詳細オプション（指定がある場合のみ適用）**
   - **移調（キー）**：フルート編成時は最適キー（F, G, C, Bb 等）または指定キー／ビッグバンド編成時はホーン定番キー（Bb, Eb, F, Ab, C 等）へ自動または指定移調
   - **テンポ**：原曲準拠 / ゆったりめ / 軽快め / ビッグバンド定番テンポ（バラード ♩≈68 / ミディアム・スウィング ♩≈116 / ブライト・スウィング ♩≈156 / アップテンポ ♩≈196）/ 指定BPM（`<sound tempo="..."/>` に反映）
   - **コードネーム表示**：スタイルに合わせる / 表示する（`<harmony>` 出力） / 非表示
   - **強弱・アーティキュレーション**：表現重視（スラー・強弱・ブレス詳細） / 読みやすさ重視（シンプル）

### Step 3: 2〜5管アレンジの設計とスコア MusicXML 生成

1. [styles.md](./references/styles.md) を読み込み、指定された管数（2〜5管）・スタイル・難易度・役割分担・**主旋律の忠実保持ルール**を確認する（クラシック・唱歌・バラード等は原曲メロディの音高・リズムを忠実に維持し、ジャズ・ボサノバ・ケルト等はスタイルらしい変化を許容する）。
2. `*_score.musicxml`（N段譜フルスコア）**1ファイル** と、アレンジ概要を約400字の日本語でまとめた **`*_summary.txt`**（曲の雰囲気・編成・各パートの役割や聴きどころ・演奏ポイント）を作成する（パート譜用 MusicXML の切り出しは Step 4 のスクリプトが自動で行うため、個別に作成しなくてよい）。
3. 音色指定は全パートの `<score-instrument>` / `<midi-instrument>` に Flute（MIDI program 74）を設定し、ダイナミクス・スラー・フェルマータ・テンポ（`<sound tempo="..."/>`）を含めて MuseScore 4 のリアル再生が自然になるようにする。

### Step 4: 一括検証・パート分割・MuseScore 4 レンダリング

共通スクリプト [render_ensemble.py](./scripts/render_ensemble.py) を **1回実行するだけ** で、「パート別 MusicXML 切り出し → 音域チェック → `.mscz` / スコアPDF / パート譜PDF（1〜N）/ リアルMP3 の一括書き出し → 各PDF最終ページ右下への難易度表記（例：`初級：★☆☆☆☆`）の刻印」が完了する：

```powershell
python .agents/skills/flute-duo-arranger/scripts/render_ensemble.py "<生成した_score.musicxml>" --level <star1|star2|star3|star4|star5>
```

※ `[WARN]` で推奨音域外の警告が出た場合のみ、`<生成した_score.musicxml>` を調整して再度 `render_ensemble.py` を実行する。

### Step 5: Google Drive へのフォルダ分け保存

出力完了後、Google Drive の保存先 `WindFlow` フォルダ（`10a-eexkR-ErebfB4-G6rE8BH-l4YwJce`）に曲ごとのサブフォルダを作成し、生成ファイルをアップロードする（`render_ensemble.py` が自動で実行する）：

1. 親フォルダ内を確認し、同じ曲名フォルダがなければ作成する：
   ```powershell
   gdrive readonly ls 10a-eexkR-ErebfB4-G6rE8BH-l4YwJce
   gdrive mutate mkdir "<曲名>" --parent 10a-eexkR-ErebfB4-G6rE8BH-l4YwJce
   ```
2. 生成されたファイル（`*_score.pdf`, `*_flute*.pdf`, `*_score.mp3`, `*_score.mscz`, `*_score.musicxml`）をその曲フォルダへアップロードする：
   ```powershell
   gdrive mutate upload "<ファイルパス>" --parent <曲フォルダID>
   ```

### Step 6: 結果報告と微調整

1. 生成した各ローカルファイルへのクリック可能なリンクと、保存先の Google Drive フォルダ URL（`https://drive.google.com/drive/folders/<曲フォルダID>`）を提示する。
2. アレンジの要点を簡潔に伝え、パートごとの修正要望があれば対話で調整する。

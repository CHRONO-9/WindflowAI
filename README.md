# WindFlow AI — 管楽器アレンジ DAW

リードシートやピアノ譜（PDF / MIDI / MusicXML）から、管楽器アンサンブルのアレンジを作成するダークモードDAW風Webアプリです。

## 主な機能
- **入力**: リードシート直接入力、PDF（Audiveris OMR連携 / Geminiマルチモーダル）、MIDI、MusicXML（ピアノ譜からの自動リードシート変換）
- **管楽器編成**: フルート二重奏（2管・役割交代）、ホーンセクション3管、サックス四重奏、金管五重奏、木管五重奏、ジャズ5管 ＋ パートの自由編集
- **アレンジ設定**: 方向性、ジャンル、曲の長さ（8/16/32小節）、演奏難易度（音域制限）、曲中での役割交換（4/8小節ごと）
- **DAW機能**: マルチトラック・ピアノロール、パート別スコア（実音 / 移調譜切替）、Web Audio API 管楽器シンセ再生（Mute / Solo / 音量調整）、MusicXML & MIDI 書き出し
- **AIエンジン**: APIキー不要のデモモード ＋ 画面設定から Gemini API キーを登録してのLLM生成

## 起動方法
```powershell
python server.py
```
起動後、ブラウザで http://localhost:8080 を開いてください。

> PDFの五線譜読み取り精度を最大化するため、[Audiveris](https://github.com/Audiveris/audiveris) のインストールを推奨します（`server.py` が自動で検出して連携します）。

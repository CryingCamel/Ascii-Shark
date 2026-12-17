<div align="center">

<img src="assets/logo.svg" width="88" height="88" alt="ASCII Shark Logo" />

# ASCII Shark

AI デスクトップクライアントのウィンドウ全体で ASCII のサメと魚群が泳ぐプラグイン（Antigravity / DeepSeek Harness / Claude Desktop / Codex 対応）。

[**简体中文**](./README.md) · [**English**](./README.en.md) · [**日本語**](./README.ja.md) · [**Français**](./README.fr.md)

<p>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0--only-2563eb?style=flat-square" alt="License: GPL-3.0-only" /></a>
  <img src="https://img.shields.io/badge/Clients-Antigravity%20%7C%20DSH%20%7C%20Claude%20%7C%20Codex-0f172a?style=flat-square" alt="Supported Clients" />
  <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11%20x64-1e293b?style=flat-square" alt="Platform: Windows" />
  <a href="./NOTICE"><img src="https://img.shields.io/badge/Attribution-NOTICE-7c3aed?style=flat-square" alt="Attribution Notice" /></a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/hero-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="assets/screenshots/hero-light.png" />
  <img src="assets/screenshots/hero-dark.png" width="100%" alt="ASCII Shark プレビュー" />
</picture>

<sub>リポジトリ内のオフライン用ページで描画したもので、実際の会話内容は含まれていません。</sub>

</div>

> 補足：GPL-3.0-only で公開している個人のコミュニティ派生プロジェクトです。Anthropic・Google・OpenAI・DeepSeek および上流 `ascii-sharks`・`Obsidian Prism` の作者とは公式な関係はありません。

---

## 概要

[stackedlol/ascii-sharks](https://github.com/stackedlol/ascii-sharks) の ASCII 海とサメ群を普段使う AI クライアントに載せ、あわせて [Obsidian Prism](https://github.com/RMvdesi/obsidian-prism) のクリック文字波紋を組み合わせたものです。描画レイヤーはクリックや文字選択をすべて透過し、ライト／ダークテーマもクライアントに合わせて自動で切り替わります。

このリポジトリに 4 クライアント分をまとめています：

- **Google Antigravity**（[`packages/antigravity`](./packages/antigravity)）：設定パネル付きの通常版。Sidecar + CDP で注入するためクライアント本体は書き換えません。
- **DeepSeek Harness (DSH)**（[`packages/dsh`](./packages/dsh)）：通常版。「設定 → ASCII海洋」からそのまま調整できます。
- **Claude Desktop**（[`packages/claude`](./packages/claude)）：**通常版**（内蔵の Claude Code 画面にも対応）。透過 Electron オーバーレイ + Win32 ウィンドウ追従（`koffi`）で動作し、`app.asar` 改変も CDP ポート開放も不要です。ウィンドウ右下のクイックボタン・フレームレス設定パネル・システムトレイ・3 種のプリセットを備えています。
- **Codex デスクトップ版**（[`packages/codex`](./packages/codex)）：**まだ作りかけのプレビュー版**です（下記参照）。

### Codex 版の現状について

Codex 版は今のところ「デフォルト 5 匹のサメがウィンドウに追従して泳ぐ・クリックで波紋が出る・`Ctrl+Alt+Shift+O` で一時停止できる」ところまでです。**GUI の設定画面やサメ個別の編集入口はまだありません**。透明度や速度、波紋のオン／オフを変えるには `data/settings.json` を手で編集するか起動引数を渡す必要があります。また、Windows のシングルモニター環境でしか確認していません。ちゃんとカスタマイズして使いたい場合は Antigravity 版・DSH 版・Claude Desktop 版をおすすめします。

---

## 4 クライアント比較

| 項目 | Google Antigravity (`packages/antigravity`) | DeepSeek Harness (`packages/dsh`) | Claude Desktop (`packages/claude`) | Codex Desktop (`packages/codex`) |
| :--- | :--- | :--- | :--- | :--- |
| 状態 | 通常版 | 通常版 | 通常版 | プレビュー版（設定 UI なし） |
| 仕組み | Sidecar デーモン + CDP 注入 | DSH ネイティブプラグイン（`client.js`） | 透過 Electron ウィンドウ + Win32 追従 | 透過 Electron ウィンドウ + Win32 追従 |
| サメ編成 | 最大 8 匹・8 種類を自由に追加／削除、体長と色を個別設定 | 同左 | 同左（既定は暖アンバー 5 匹編成） | 固定 5 匹 |
| 外観・波紋 | 魚群密度、不透明度、インク色（ピッカー付き）、速度、文字サイズ、クリック波紋 | 同左 | 同左（3 種のクイックプリセット・テーマ上書き・ウィンドウ内ボタン位置付き） | `data/settings.json` 手動編集または起動引数のみ |
| 設定の開き方 | `Ctrl+Alt+Shift+S` または「設定 → 外観」下部 | 「設定 → ASCII海洋」 | Claude ウィンドウ内サメボタン / `Ctrl+Alt+Shift+S` / トレイアイコン | GUI なし（`Ctrl+Alt+Shift+O` で一時停止／再開） |
| 設定保存先 | `~/.gemini/config/ascii-shark.json`（複数ウィンドウ同期） | `localStorage`（`dsh-ascii-shark.settings.v1`） | `packages/claude/data/settings.json` | `packages/codex/data/settings.json` |

---

## Claude Desktop プレビュー

ライトモードでも各カラー（アンバー／コーラル／ティール／インディゴ／バイオレット）が灰色にくすまないよう発色を調整し、ウィンドウ内ボタンからリアルタイムに編集できる設定モーダルを備えています：

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/claude-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="assets/screenshots/claude-light.png" />
    <img src="assets/screenshots/claude-light.png" width="100%" alt="Claude Desktop ASCII Shark プレビュー" />
  </picture>
</p>

<p align="center">
  <img src="assets/screenshots/claude-settings-light.png" width="460" alt="Claude Desktop ASCII Shark 設定パネル" />
</p>

---

## カスタマイズ内容（Antigravity・DSH & Claude Desktop）

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/settings-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="assets/screenshots/settings-light.png" />
    <img src="assets/screenshots/settings-dark.png" width="100%" alt="ASCII Shark 設定パネル" />
  </picture>
</p>

変更はすべてリロード不要でそのまま反映されます：

- **サメ一覧**：初期状態は 5 匹（ハンマーヘッド 100%、クラシック 86%、クラシック 77%、ナース 84%、アオザメ 70%）。クラシック、ハンマーヘッド、グレートハンマー、タイガー、ゼブラ、アオザメ、オナガザメ、ナースの 8 種類から最大 8 匹まで追加・削除でき、1 匹ごとに体長（50–160%）と色（オリジナル／ティール／インディゴ／バイオレット／アンバー／コーラル）を分けられます。
- **魚群と見た目**：魚群密度 0–200%、不透明度 0–100%（既定 24%）、インク色（テーマ追従／5 プリセット／カスタム色）、速度 40–200%、文字サイズ 75–140%（描画グリッドのみ変更）。
- **クリック波紋**：既定オン・強度 40%。本文エリアでは主張を抑える減衰付きで、不要なら個別にオフにできます。Antigravity 版では Obsidian Prism 側の波紋も有効な場合にパネル内で案内を出します。

### 8 種類のサメ一覧

追加時に選べる 8 種類を、実際の ASCII 描画エンジンそのままの原色で並べています（体長と配色は 1 匹ごとに変更可能）：

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/species-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="assets/screenshots/species-light.png" />
    <img src="assets/screenshots/species-dark.png" width="100%" alt="8 種類の ASCII サメ一覧" />
  </picture>
</p>

- `classic` と `mako` はシャープな基本シルエット（`mako` はやや細身で青みが強め）；
- `hammerhead` と `greathammer` は T 字の頭部（`greathammer` の方が幅広い）；
- `tiger` は縦縞、`zebra` は細長い暖色系、`nurse` は丸みのあるヒレ、`thresher` は長い鞭のような尾が特徴です。

---

## インストールとアンインストール

[GitHub Releases](https://github.com/CryingCamel/Ascii-Shark/releases) から該当する ZIP を落とすか、リポジトリをクローンして各ディレクトリから導入してください。

### 1. Google Antigravity（`packages/antigravity`）

```powershell
cd packages\antigravity
pwsh -File .\Install.ps1
```

- `%USERPROFILE%\.gemini\config\plugins\ascii-shark` に配置され、設定は `%USERPROFILE%\.gemini\config\ascii-shark.json` に保存されます（再実行時は既存設定を保持、初期化は `-ResetConfig`）。
- Antigravity の CDP ポートが必要です（Obsidian Prism 未導入時はショートカットのリンク先末尾に `--remote-debugging-port=0` を付けて再起動してください）。
- `Ctrl+Alt+Shift+S` か「設定 → 外観」で設定パネル、`Ctrl+Alt+Shift+O` で一時停止／再開。アンインストールは `pwsh -File .\Uninstall.ps1`。

### 2. DeepSeek Harness（`packages/dsh` / npm `dsh-ascii-shark`）

- **プラグイン市場（おすすめ）**：DSH の **設定 → プラグイン** で `dsh-ascii-shark` を検索して導入・有効化し、`Ctrl+R` でリロード。
- **Web 版**：`dsh plugin --profile web add dsh-ascii-shark`
- **ローカルフォルダ**：`packages\dsh` で `pwsh -File .\Install.ps1` を走らせたあと、DSH の「ローカルフォルダからインストール」で同フォルダを選択。

### 3. Claude Desktop（`packages/claude`）

```powershell
cd packages\claude
pwsh -File .\Install.ps1
```

- `app.asar` を変更せず、CDP デバッグポートも不要です。Claude Desktop のメインウィンドウ（内蔵の Claude Code 画面を含む）に追従し、ヘッドレス `claude-code` CLI 子プロセスは自動で除外します（中国本土ミラー利用時は `-ChinaMirror`、自動起動登録を省く場合は `-NoAutoStart`）。
- ウィンドウ右下の半透明サメボタン（設定で左下へ移動／非表示可、右クリックで一時停止／再開）、`Ctrl+Alt+Shift+S`、またはシステムトレイから設定パネルを開けます。削除は `pwsh -File .\Uninstall.ps1`。

### 4. Codex デスクトップ版（`packages/codex`）

```powershell
cd packages\codex
pwsh -File .\Install.ps1
```

- 依存関係の導入・ビルド・ログイン時タスク `CodexAsciiOcean` の登録を行います。GUI 設定はまだないため、`Ctrl+Alt+Shift+O` または `data/settings.json` で調整してください。削除は `pwsh -File .\Uninstall.ps1`。

---

## ライセンスとクレジット

サメと魚のシミュレーションは MIT の [stackedlol/ascii-sharks](https://github.com/stackedlol/ascii-sharks)（Copyright © 2026 drewdi, commit `a0074c16`）がベースですが、全パッケージに **Obsidian Prism 1.0.7** の `ripple-core.js`（**GPL-3.0-only + Section 7**, Copyright © 2026 RMvdesi）を含めているため、リポジトリ全体は **GPL-3.0-only** として対応ソース一式とともに公開しています。詳細は [`LICENSE`](./LICENSE)、[`NOTICE`](./NOTICE)、[`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) を参照してください。

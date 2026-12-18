# 日本平パークウェイ（静岡側） XRiftワールド

静岡英和学院大学通過後の日本平動物園駐車場入口から日本平山頂駐車場入口までを対象にした、XRiftワールドの技術検証用プロジェクトです。

現在はXRift公式テンプレートを基にしたグレーボックス段階です。380点のOSM道路ノード間から算出した暫定距離は6,985.531mです。1ワールド単位=1mで、100m間隔の距離標、OSM頂点を含む1,038点の道路中心線、トンネル、旧料金所跡2箇所（山頂側は位置推定）、連続した道路端・防護柵、簡易地形、衝突を実装中です。OSMと国土地理院DEM5Aの値は暫定入力で、利用条件が確定していません。

## 代表区間グレーボックス

- 動物園駐車場入口から山頂駐車場入口までの暫定約6.98kmを、1ワールド単位=1mで配置
- 道路交通センサスの代表断面値を使い、車道幅を起点〜5,719.113mは6m、その先は7mで設定。行政界との重ね合わせによる暫定位置で、終点側約466mは7mを推定延長。実測幅・連続測量値ではない
- 0.0kmから6.9kmまで、100m間隔の暫定距離標を配置（正式な道路管理者標識ではない）
- 3km・3.5km付近のStreet Viewで「50」「40」に見える路面数字と3.5km付近の赤い斜線状表示を確認し、概算表現を実装してXRift version 35へアップロード済み。寸法・表示の意味とXRift上の表示は未確認。3km付近の黄色い斜線状表示は未実装
- ミニマップ下に現在の通称区間と起点距離を100m単位で表示（通称位置・距離とも暫定）
- OSMの道路ノードを含めて中心線を10m以下の間隔にし、100mアンカー71点と中心線1,038点を配置。水平弦長と暫定距離の差は約0.45m
- 道路中心線の勾配・カーブを路面メッシュと固定コライダーへ反映
- 道路面・両側の路肩ライン・防護柵をミター接続の連続メッシュで配置。中央線は10m間隔のサンプルから同じ長さの破線を生成
- 防護柵の支柱は一般道路向けの土中設置C/B種を参考に4m間隔とした。現地の形式・間隔は未確認
- 10mごとの植栽地点から針葉樹・広葉樹型を両側二列で約2,800本配置し、低木は40mごとに配置。枝葉を重ねた樹冠・三房の樹冠と質感は手続き生成で、植生形状・位置は景観用近似
- 旧料金所跡は動物園側をユーザー申告位置、山頂側を資料に基づく推定位置として表示
- トンネルの簡易アーチを配置。現地形状の確認と外観調整は未完了
- 山頂駐車場入口にかかる簡易展望デッキと、起点付近の未確認茶畑・盛土表現は削除
- 現地にない開始ゲートや案内看板は設置しない
- 車両モデルを使わず、徒歩移動を前提にした体験導線へ整理
- 物理設定は無限ジャンプ・飛行を無効化し、道路外は簡易地形へ落ちる構成
- ルートはOSM中心線から算出した暫定値。公式測量線形、標高データの利用条件、実在施設・写真等の権利は未確定
- 暫定データの出典と公開条件は `public/attribution.txt` に記録

## Issue #3 検証記録

### 検証環境

- Node.js `v24.22.1`
- npm `11.19.1`
- XRift CLI `@xrift/cli@0.27.0`
- 生成元：XRift公式ワールドテンプレート

### 再現手順

```bash
npx --yes @xrift/cli@0.27.0 create world nihondaira-world --no-interactive
cd nihondaira-world
npm run typecheck
npm run build
npm run dev -- --host 127.0.0.1
```

別ターミナルで開発サーバーの応答を確認する。

```bash
curl -fsS http://127.0.0.1:5173/
curl -fsSI http://127.0.0.1:5173/src/World.tsx
```

### 期待値と実測結果（2026-12-17）

| 確認項目 | 期待値 | 実測結果 |
|---|---|---|
| `npm run typecheck` | エラーなし | 成功 |
| `npm run build` | `dist/` を生成して終了 | 成功、Vite build完了 |
| `/` | HTMLを返す | HTTP 200、`src/dev.tsx`を含むHTMLを取得 |
| `/src/World.tsx` | JavaScriptモジュールを返す | HTTP 200、`Content-Type: text/javascript` |
| `npm run dev:vr` の `/` | HTTPSでHTMLを返す | 自己署名証明書を許容したCLI確認でHTTP 200 |
| `npm run dev:vr` の `/src/World.tsx` | HTTPSでJavaScriptを返す | 自己署名証明書を許容したCLI確認でHTTP 200 |

### 未確認事項・外部依存・人の操作待ち

- XRift上での公開ワールド起動確認（version 35を2026-12-19にアップロード済み。3km・3.5km付近の概算路面表示と植生改善を含む。画面表示・起動・公開範囲・閲覧対象は未確認）
- HTTPS環境でのWebXR実機確認（VRヘッドセットを含む）
- 対象端末の性能目標、ワールド規模、アセット上限、ネットワーク条件
- 静岡側ルートの地形・道路・景観データの出所と利用許諾
- 対象端末・XRヘッドセットを使った人手テスト

上記は本Issueのローカル検証範囲外であり、確認できるまで公開版の受入条件を満たさない。

XRiftで動作するWebXRワールドを作成するための公式テンプレートです。

## 概要

このテンプレートは、XRift CLIで新しいワールドプロジェクトを作成する際に使用されます。React Three Fiber、Rapier物理エンジン、Three.jsを使用した3Dワールドの基本構成がセットアップ済みで、すぐに開発を始められます。

## このテンプレートに含まれる機能

- **React Three Fiber**: Reactコンポーネントとして3Dシーンを構築
- **Rapier物理エンジン**: リアルな物理演算（衝突判定、重力など）
- **Three.js**: WebGLベースの3Dグラフィックス
- **Module Federation**: XRiftプラットフォームでの動的読み込み対応（`three/addons` を shared 依存として利用可能）
- **TypeScript**: 型安全な開発環境
- **サンプルワールド**: 物理演算やオブジェクト配置の実装例

## 使い方

### 1. XRift CLIをインストール

```bash
npm install -g @xrift/cli
```

### 2. XRiftにログイン

```bash
xrift login
```

### 3. 新しいワールドプロジェクトを作成

```bash
xrift create world my-world
```

### 4. 開発サーバーを起動

```bash
cd my-world
npm install
npm run dev
```

ブラウザで http://localhost:5173 を開くと、一人称視点でワールドを確認できます。

| 操作 | キー |
|------|------|
| 視点操作 | 画面クリックでマウスロック → マウス移動 |
| 移動 | W / A / S / D |
| ジャンプ | Space・E |
| インタラクト | 照準を合わせてクリック |
| マウスロック解除 | ESC |
| ダッシュボードを開く | ESC（マウスロックしていないとき）・右上の ☰ |

#### デバッグウィンドウで確かめる

ダッシュボードの「開発向け設定」でデバッグウィンドウをオンにすると、本番と同じく画面の左に FPS・ジオメトリとテクスチャの数・VRAM の概算・位置や移動の状態が出ます。物を置く位置や、ワールドの重さを確かめるのに使えます。

#### スマートフォンの操作で確かめる

Chrome の DevTools のデバイスモード（タッチ）で開くと、本番と同じ仮想ジョイスティックとボタン（掴む／離す・インタラクト・ジャンプ）が出ます。画面をなぞると見回せます。同じ LAN のスマートフォンからは `npm run dev -- --host` で開けます。

#### VR で確かめる

画面右上の「🥽 Enter VR」から VR に入れます。ヘッドセットが無くても、localhost ではエミュレーター（Meta Quest 3 相当）の操作パネルでコントローラーを動かして試せます。

| 操作 | コントローラー |
|------|------|
| 移動 | 左スティック |
| 回転 | 右スティック（45° ずつ） |
| ジャンプ・座席から降りる | A |
| インタラクト | トリガー（手はピンチ） |
| 掴む / 置く | グリップを握る / 離す（持っている手のトリガーで「使う」） |

ヘッドセット（Quest など）で開くときは、WebXR に HTTPS が必要なので次のコマンドで起動し、ヘッドセットのブラウザで表示される `https://<PC の IP>:5173` を開きます（自己署名の証明書なので、警告が出たら続行してください）。

```bash
npm run dev:vr
```

### 5. ビルド

```bash
npm run build
```

## 開発コマンド

```bash
# 開発サーバー起動（ホットリロード有効）
npm run dev

# ヘッドセットから開ける HTTPS の開発サーバー起動
npm run dev:vr

# プロダクションビルド
npm run build

# ビルド結果のプレビュー
npm run preview

# TypeScript型チェック
npm run typecheck
```

## 物理設定（physics）

xrift.jsonの`world.physics`セクションでワールドの物理動作をカスタマイズできます。

| 設定 | 型 | デフォルト | 説明 |
|------|-----|---------|------|
| `gravity` | number | 9.81 | 重力の強さ |
| `allowInfiniteJump` | boolean | true | 無限ジャンプを許可するか |
| `allowFly` | boolean | true | 浮遊モード（フライモード）を許可するか |
| `respawnThreshold` | number | -10 | この高さ（Y 座標）を下回るとスポーン地点へ戻す。スポーン地点より低くする |

### 例：アスレチックワールド（無限ジャンプ禁止）

```json
{
  "world": {
    "physics": {
      "allowInfiniteJump": false
    }
  }
}
```

### 例：低重力ワールド

```json
{
  "world": {
    "physics": {
      "gravity": 3.0
    }
  }
}
```

## AI Agent Skills

AIコーディングエージェントを使ってワールドを制作する場合、以下のコマンドでXRiftワールド制作に必要な情報をエージェントに取り込めます。

```bash
npx skills add WebXR-JP/xrift-skills
```

対応エージェント: Claude Code, Cursor, Copilot, Codex 等（40以上）

## ドキュメント

ワールド開発の詳細（アセットの読み込み、SpawnPoint、Interactable、useInstanceStateなど）については、公式ドキュメントをご覧ください。

**[docs.xrift.net](https://docs.xrift.net)**

## 関連リンク

- [xrift-world-components](https://github.com/WebXR-JP/xrift-world-components) - ワールド開発用コンポーネントライブラリ
- [xrift-cli](https://github.com/WebXR-JP/xrift-cli) - XRift CLI
- [XRift](https://xrift.net) - XRiftプラットフォーム

## サポート

- Issues: [GitHub Issues](https://github.com/WebXR-JP/xrift-world-template/issues)

## ライセンス

MIT

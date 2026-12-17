# ローカル性能基準値

計測日: 2026-12-17  
基準コミット: `cbd9add`
対象: `nihondaira-world/dist` のローカルビルド

## ビルド成果物

| 指標 | 値 | 備考 |
|---|---:|---|
| 全JavaScript | 9,924,469 bytes | 33ファイル。XRiftの共有チャンクを含む |
| 全JavaScriptのgzip合計 | 2,683,510 bytes | ファイル単位のgzipサイズ合計 |
| 共有チャンク等を除くJavaScript | 1,224,043 bytes | 17ファイル。`__federation_shared_*`、Rapier、HLSを除外した暫定値 |
| 共有チャンク等を除くgzip合計 | 495,435 bytes | 同上 |
| 道路メッシュ中心線 | 116点 / 20m間隔 | 100mアンカーと整合 |
| 100mキロポスト用アンカー | 24点 / 0.0〜2.3km | 自作表示 |

## 確認済み範囲

- `npm run typecheck`
- `npm run build`
- `npx --yes @xrift/cli@0.27.0 check`
- HTTPSローカル開発サーバーのHTML・Worldモジュール疎通
- 実寸ルートの点数、間隔、アンカー整合、実長2294.5m
- `node scripts/measure-local-bundle.mjs` によるJavaScriptサイズとgzipサイズの再計測

## 未計測範囲

- 実行中のFPS、フレーム時間、GPUメモリ
- Quest等のXR実機でのロード時間・描画負荷
- 対象端末を決めた正式な性能目標

## 再計測手順

1. `cd nihondaira-world && npm run build` で本番ビルドを作る。
2. リポジトリのルートへ戻り、`node scripts/measure-local-bundle.mjs` を実行する。
3. 全JavaScriptと共有チャンク等を除くJavaScriptのファイル数・バイト数・ファイル別gzip合計を記録する。
4. 端末別の実行時性能は、選定した同じ端末・ブラウザー・画面解像度でローカル起動し、ダッシュボードの開発者設定からデバッグ表示を有効にする。開始地点・約1.15km地点・終点で、ロード完了後30秒間のFPS、ジオメトリ数、テクスチャ数、VRAM概算を記録する。VR実機では同じ地点と記録項目を使う。

端末、ブラウザー、解像度、ビルドコミットを記録してから同じ条件で比較する。現在は対象端末と性能目標が未決定のため、比較手順のみを定め、合否閾値は設定しない。この基準値はローカル比較用であり、公開判定やXR実機受入の代替にはしない。

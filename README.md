# xrift_test1

## 日本平パークウェイ XRiftワールド

静岡英和学院大学を過ぎた日本平動物園駐車場入口（ユーザー申告の旧料金所位置）から、日本平山頂駐車場入口までを再現するXRiftワールドです。OSM道路中心線から算出した暫定距離は約6.98kmです。1ワールド単位=1mとし、道路・勾配・カーブ・100m間隔の距離標、旧料金所跡2箇所（山頂側の位置は推定）、途中のトンネル、反射ポール、防護柵、植生、海面の抽象表現、遠景、環境音を実装中です。

開始地点は徒歩体験です。道路沿いには起点から100mごとの暫定距離標を配置します。実際の道路標識の位置・番号は未確認です。現地にないゲートや案内看板、車両モデルは設置しません。

XRiftの最新アップロードはversion 47です。ミニマップのOpenStreetMap著作権ページとODbL 1.0本文への個別リンクを反映しました。XRift上の表示状態・可読性、実機性能、OSM由来経路データのODbL上の分類は未確認です。アップロードは利用承認を意味しません。

## ローカル検証

```bash
cd nihondaira-world
npm install
npm run typecheck
npm run build
npx --yes @xrift/cli@0.27.0 check
# XRiftへのアップロードを行わないローカル総合確認
cd .. && scripts/verify-local.sh
```

XRift開発環境は、`npm run dev:vr -- --host 127.0.0.1` でHTTPS起動します。地理データの出所・利用条件・未解決事項は [ルート・データ台帳](docs/nihondaira-route-data-ledger.md) に記録しています。

XRiftの端末サポートと、このPJで未検証の項目は [XRift対応端末・開発条件の確認](docs/xrift-platform-verification.md) に記録しています。

# xrift_test1

## 日本平パークウェイ XRiftワールド

静岡側の池田側から日本平山頂方向へ向かう代表区間を、1ワールド単位=1mの実寸基準で短時間の景観体験として検証するワールドです。現在は、実距離約2.3kmの道路・勾配・カーブ・100m間隔のキロポスト・反射ポール・防護柵・植生・道路と木の手続き生成テクスチャ・手続き生成の茶畑テラス・駿河湾を抽象化した海面・遠景の山並み・展望デッキ・手続き生成の環境音を含むグレーボックスを実装しています。

開始地点は徒歩体験です。画面内の操作表示で徒歩操作を案内し、道路沿いには100m間隔のキロポストを配置します。現地にないゲートや案内看板は設置しません。車両モデルやレース表現は制作対象にせず、実在道路での運転を促さない表示を維持します。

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

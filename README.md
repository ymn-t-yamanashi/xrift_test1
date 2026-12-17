# xrift_test1

## 日本平パークウェイ XRiftワールド

静岡側の池田側から日本平山頂方向へ向かう代表区間を、短時間の景観体験として検証するワールドです。現在は、道路・勾配・カーブ・防護柵・植生・手続き生成の茶畑テラス・駿河湾を抽象化した海面・遠景の山並み・開始ゲート・操作／安全案内板・展望デッキ・山頂側の終了ゲート・手続き生成の環境音を含むグレーボックスを実装しています。

開始地点にはXRiftの運転席対応車両を配置しています。案内板の「運転する」から着席し、加減速を平滑化した前後移動と左右旋回を確認できます。レースや速度競争を目的にせず、実在道路での運転を促さない表示を維持します。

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

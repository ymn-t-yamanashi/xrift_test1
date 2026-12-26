# 日本平パークウェイ（静岡側）XRiftワールド

静岡側の日本平パークウェイを、XRift上で徒歩体験できるワールドとして制作しています。道路の形状と高低差を保ちながら、沿道の景観を段階的に再現します。車両モデルは置きません。

## 対象範囲と再現方針

- 対象は静岡市駿河区池田側から日本平山頂駐車場入口までです。
- ルートデータ上の全線は約6.986kmです。道路中心線などの公開データから作った暫定モデル値で、現地測量による確定距離ではありません。
- 1ワールド単位を1mとして制作します。この設定だけで現地との縮尺一致が保証されるわけではありません。
- 距離標はモデル上で100m間隔に置きます。実際のキロポストの番号・位置との照合は未完了です。
- 仮想ガードレールはモデル道路端から外側へ2mに置きます。

推定値と確認済み情報の出典・加工方法は[ルート・データ台帳](https://github.com/ymn-t-yamanashi/xrift_test1/blob/feat/nihondaira-xrift-world/docs/nihondaira-route-data-ledger.md)を参照してください。

## 現在の開発状況

ワールド本体は[開発ブランチ](https://github.com/ymn-t-yamanashi/xrift_test1/tree/feat/nihondaira-xrift-world/nihondaira-world)で開発しています。現在は全区間を初期読み込みし、左上に読み込み進捗を表示する構成です。

目標は描画品質を保ったまま240fps以上、VRAM使用量100MB以下です。これらは達成保証値ではなく目標値です。iPhone 16eを含む実機での確認は未完了です。端末条件と検証状況は[XRift対応端末・開発条件の記録](https://github.com/ymn-t-yamanashi/xrift_test1/blob/feat/nihondaira-xrift-world/docs/xrift-platform-verification.md)にまとめています。

## ローカル開発

```bash
git clone https://github.com/ymn-t-yamanashi/xrift_test1.git
cd xrift_test1
git switch --track origin/feat/nihondaira-xrift-world
cd nihondaira-world
npm ci
npm run dev
```

型チェックと本番ビルドは次のコマンドで実行できます。

```bash
npm run typecheck
npm run build
```

XRift向けHTTPS開発サーバーは次のコマンドで起動します。

```bash
npm run dev:vr -- --host 127.0.0.1
```

## 計画・チケット

- [プロジェクトロードマップ](ROADMAP.md)
- [GitHub Project #6](https://github.com/users/ymn-t-yamanashi/projects/6)

## バージョンタグ

タグは `Ver_0.1.YYYY.MM.DD.N` の形式を使います。`Ver_0.1.` は指示がない限り固定し、末尾の連番 `N` は日付ごとに1から始め、同じ日付のタグで増やします。

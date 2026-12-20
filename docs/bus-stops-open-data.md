# 公開バス停留所の照合

[国土交通省 国土数値情報 バス停留所 第3.0版](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-P11-v3_0.html)の2022年度静岡県GMLを使用した。公開ページはオープンデータとして[国土数値情報ダウンロードサイト利用規約](https://nlftp.mlit.go.jp/ksj/other/agreement.html)を指定している。出典と加工の旨をミニマップに表示する。

指定開始地点から山頂駐車場入口までの暫定中心線から30m以内を照合した。「遊木の森入口」（約4,327m、約2.08m）、「日本平夢テラス入口」（約6,637m、約2.87m）、「日本平ロープウェイ」（約6,960m、約1.01m）の3件が該当した。距離はモデル起点からの駅程と中心線からの横距離。原典の点は上下方向の停留所をまとめる場合があり、標柱の側・設置位置・現況は確定できない。ミニマップに参考位置を表示し、標柱は追加していない。

取得ZIPのSHA-256は `b520eeaf6be106acd2f3f9c77930fdd7b69a55f073971f177a5efcafc0df11c1`。抽出時にハッシュを照合する。再取得とローカル検証は次のとおり。

```sh
python3 scripts/extract-bus-stops.py
python3 scripts/extract-bus-stops.py --input /path/to/P11-22_22_GML.zip
node scripts/verify-bus-stops.mjs
```

## 追加調査

[静岡市しずマップ](https://www.city.shizuoka.lg.jp/s8957/s008969.html)は手続き不要の地理情報を案内している。個々のレイヤーと対象範囲は未取得のため、道路設備の位置には採用していない。[旧しずみちinfoの案内](https://opendata-api-wiki-dot-shizuokashi-road.appspot.com/Welcome)では道路規制情報の配信終了が告知されている。国土地理院の[基盤地図情報](https://service.gsi.go.jp/kiban/app/help/)は測量法上の承認が必要になる場合があるため、今回の追加データには使用していない。

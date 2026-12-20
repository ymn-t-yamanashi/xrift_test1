# 環境省の植生図を使った景観

[環境省 生物多様性センター 現存植生図2024 中部ブロック](https://www.arcgis.com/home/item.html?id=0d209199d8a2446cb88b805cc21844dc)を2026年12月20日に取得した。公開サービスの利用規約は[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)と互換性がある。元の[利用規約](https://www.biodic.go.jp/copyright/terms_of_service.html)も参照。調査年度は1999〜2023年で、日本平周辺の抽出区画には2000年作成のものが含まれる。

公式の[地物検索サービス](https://svr-moej.gisservice.jp/arcgis/rest/services/Hosted/veg2024bk5/FeatureServer/0)から対象範囲のポリゴンを取得し、ワールド座標へ変換した。101区画の境界と作成年、分類を保存する。原資料は1/25,000の植生図で、現地の個々の樹木や畝の測量結果ではない。

- 森林区画では広葉樹・針葉樹の分類を樹木配置に使用する。区画境界から3m以内と区画外では従来の土地利用による推定を使用する。
- 茶畑には畝、竹林には竹の群れ、低木群落には低木、果樹園には剪定した樹形を配置する。畝の方向は区画の長軸から推定し、間隔・高さ・色・竹の本数は手続き生成による近似とする。
- 道路・建物・駐車場・架空線との余裕を検査する。果樹園の樹種・植栽間隔・樹形は現地で未確認。区画の長軸を使い、概算の間隔で配置する。果実の種類や色は推定していない。
- 道路線形・標高・衝突面は変更しない。現況との差や区画の位置誤差があり、現地確認を継続する。

## 再生成と検証

```sh
python3 scripts/extract-vegetation.py --download
# 保存済みの公式GeoJSON応答を使う場合
python3 scripts/extract-vegetation.py --input /path/to/vegetation.geojson
node scripts/verify-vegetation-map.mjs
```

通常のワールド実行とローカル検証では公開サービスに接続しない。

## ローカル確認

抽出と同じ条件の配置検査では茶畝30,388区間、竹林1,620群、低木4,213群、果樹1,677本だった。実行時には建物・道路・架空線・既存樹木の余裕によってさらに除外される。茶畑と竹林はローカルの飛行視点でも形状を確認した。

Chrome SwiftShaderの短時間診断では696m・3,400m・6,641.735mで描画三角形が約80万・254万・33万、描画呼び出しが91・516・28回だった。視点と端末で変動する。3フレームの診断結果から実機性能は判断できない。

```sh
node scripts/measure-local-render.mjs --vegetation --diagnose
```

果樹は近距離の葉と枝、遠距離の簡略形状を切り替える。道路からの表示は `node scripts/measure-local-render.mjs --orchard --diagnose` で計測できる。

同じ固定視点で果樹追加前後を比較した。2,249m・2,294m・2,300mの三角形数は約114万→142万、250万→279万、263万→291万だった。SwiftShaderの3フレーム平均は825→1,133ms、864→990ms、868→957msだった。短時間の参考値であり、XR実機では未計測。

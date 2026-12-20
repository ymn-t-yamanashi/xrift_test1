# 静岡市の公開道路区域

国土交通省の [Project PLATEAU](https://www.mlit.go.jp/plateau/) で公開されている[静岡市（2023年度）](https://www.geospatial.jp/ckan/dataset/plateau-22100-shizuoka-shi-2023)の交通（道路）CityGMLを加工した。著作権は静岡市に帰属する。[利用条件](https://www.mlit.go.jp/plateau/site-policy/)と[公式FAQ](https://www.mlit.go.jp/plateau/faq/)に従い、出典と加工内容をワールド内に表示する。

中心線周辺の道路LOD1の水平外形101面を抽出した。道路区域内とその境界付近では、木の幹、低木、草の配置を抑える。隧道周辺は地表との上下関係を判定できないため、区域による抑制を適用しない。現地観察を基にした路肩の密な低木は、LOD1区域と重なっても既存の配置を優先する。

[国土交通省のLOD仕様](https://www.mlit.go.jp/plateaudocument02/tocD/tocD_02/%E4%BA%A4%E9%80%9A%E9%81%93%E8%B7%AF%E3%83%A2%E3%83%87%E3%83%AB%E3%81%AE_lod/)ではLOD1に車道・歩道の区別や高さがない。この区域から車道幅、路面高、路肩の材質を確定できないため、既存の縦断、横断、車道幅、ガードレールは維持する。区域の境界は公開モデルの精度に依存する。道路が重なる場所の上下関係は隧道周辺を除き未確認。

```sh
python3 scripts/extract-plateau-road-areas.py
# 取得済みCityGMLを使う場合
python3 scripts/extract-plateau-road-areas.py --gml-directory /path/to/gml
node scripts/verify-plateau-road-areas.mjs
```

取得時は約114GBのZIPから対象図郭だけをHTTP Rangeで読み、一時ディレクトリに保存する。ワールドの実行とローカル検証では外部データを取得しない。

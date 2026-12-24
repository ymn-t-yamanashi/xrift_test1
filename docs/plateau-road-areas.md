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

## 道路区域と本線の幅の照合

`node scripts/audit-plateau-road-widths.mjs` は、本線の各点で法線方向に区域の外周と穴を交差させ、中心を含む連続区間と現行車道の幅を照合する。隧道付近は除外する。重なる区域は横断方向で統合する。

今回の照合では1,016地点で中心を含む区域を確認した。4,310m付近の例では、現行車道の両端より道路区域が片側約2.97m、反対側約4.49m広い。4,300〜4,328m付近を追加調査候補とする。区域は歩道や道路用地を含む可能性があり、この差を舗装幅や待避所の寸法には採用しない。現地の路端・用途・高さは未確認。

## 4.3km付近の交差部と枝道

静岡市PLATEAUの交差部 `tran_c9a83ea6` と接続する道路面 `tran_71edd0bc` を使用した。[道路区域の出典と利用条件](plateau-road-areas.md)に従い、両面の水平外形を統合した。原CityGMLの交差部は `uro:sectionType=4`、枝道は `1`。区分の意味は[国交省の仕様資料](https://www.mlit.go.jp/plateau/file/libraries/doc/plateau_tech_doc_0061_ver01.pdf#page=65)を参照。道路の機能区分は両面とも不明（9020）。

本線との接合、枝道の舗装色と高さは推定した。枝道は公開面の端までを描画する。先の接続先と現地の舗装材、柵の有無は未確認。待避所としては扱わない。本線の柵を4,320〜4,360mで開き、公開外形と本線の外側2mへ仮想衝突柵を沿わせた。交差部に重なる左側の白線は省く。区間端はモデル距離。

```sh
# 生成にはShapely 2が必要
python3 scripts/derive-plateau-intersection.py
python3 scripts/derive-plateau-intersection.py --check
node scripts/verify-plateau-intersection.mjs
```

ローカルの徒歩視点と俯瞰は `/bench/?preview-intersection=1` と `/bench/?preview-intersection=top` で確認できる。

県オルソの外側白線を参考に本線幅を更新した際は、交差部の仮想柵経路を再生成する。区域境界と白線・舗装端は一致を保証しない。区域探索時の余幅はセンサス代表幅を基準とし、現行のモデル幅からの余幅も照合する。本線と交差部から仮想柵まで2mの離隔は専用検証で確認する。

## 山頂手前の交差部

静岡市PLATEAUの道路LOD1の交差部 `tran_d0be67ae` と接続区間 `tran_3106789a` を使用した。原データの道路構造種別はそれぞれ4と1。水平外形の合計は約922.8m²で、モデルの本線外に広がる部分を舗装面として近似した。LOD1から路面材質、車道・歩道の内訳、標高は確定できない。高さは本線と既存地形へ接続し、舗装材と柵の有無は推定として扱う。

モデル距離6,525〜6,580mでは直線的な柵を省き、交差部外周と本線から2m離した衝突境界を配置した。衝突境界中心線の測定余裕は本線から最小2.15m、区域外形から2.12m。Colliderの厚みと端延長を含む四隅の余裕はそれぞれ最小2.04m。本線と外形から2m以上離れることを検証した。区間端はモデル上の接続点で現地の柵端ではない。端では既存の柵へ衝突境界を約1.7mの接続材でつなぐため、この短い接続材は道路端から約0.35mに寄る。道路の表示と衝突には同じ面を使う。

三角形分割の上限を全域で0.8mに統一して隣接面のずれを抑える。端で本線高に合わせて重複部分を徐々に下げ、舗装のUVと色も本線の距離・横断位置に合わせる。枝道の地表余裕は描画用地形と照合する。

```sh
uv run --no-project --with shapely python scripts/derive-plateau-upper-junction.py --check
node scripts/verify-plateau-upper-junction.mjs
```

`/bench/?preview-upper-junction=1` は道路視点、`/bench/?preview-upper-junction=top` は俯瞰を表示する。出典と利用条件は本書冒頭を参照。

# 環境省の植生図を使った景観

[環境省 生物多様性センター 現存植生図2024 中部ブロック](https://www.arcgis.com/home/item.html?id=0d209199d8a2446cb88b805cc21844dc)を2026年12月20日に取得した。公開サービスの利用規約は[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)と互換性がある。元の[利用規約](https://www.biodic.go.jp/copyright/terms_of_service.html)も参照。調査年度は1999〜2023年で、日本平周辺の抽出区画には2000年作成のものが含まれる。

公式の[地物検索サービス](https://svr-moej.gisservice.jp/arcgis/rest/services/Hosted/veg2024bk5/FeatureServer/0)から対象範囲のポリゴンを取得し、ワールド座標へ変換した。101区画の境界と作成年、分類を保存する。原資料は1/25,000の植生図で、現地の個々の樹木や畝の測量結果ではない。

- 森林区画では広葉樹・針葉樹の分類を樹木配置に使用する。区画境界から3m以内と区画外では土地利用による推定を使う。茶畑・竹林・果樹園・市街地・低木群落・その他の区画では、境界付近も汎用樹木と低木を除外する。樹木には樹冠幅に応じた余裕を設け、道路脇の草も非森林区画内には置かない。
- 茶畑には畝、竹林には竹の群れ、低木群落には低木、果樹園には剪定した樹形を配置する。畝の方向は区画の長軸から推定し、間隔・高さ・色・竹の本数は手続き生成による近似とする。
- 道路・建物・駐車場・架空線との余裕を検査する。果樹園の樹種・植栽間隔・樹形は現地で未確認。区画の長軸を使い、概算の間隔で配置する。果実の種類や色は推定していない。
- 道路線形・標高・衝突面は変更しない。現況との差や区画の位置誤差があり、現地確認を継続する。

植生区画は地表色にも使用する。茶畑、竹林、果樹園、森林、市街地、低木群落の色調は推定値で、現地の色や舗装材の測量結果ではない。区画を4m格子に写して補間し、抽出範囲の端では従来の色へ戻す。未分類区画は従来の地表色を維持する。地形の高さと衝突面は変えない。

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

## 道路脇の草

森林区画と未分類の路肩に、道路端から約1〜15mの範囲で細葉の草株を推定配置する。茶畑・竹林・果樹園・市街地などの分類区画、隧道、壁・側溝、建物、駐車場、塔、案内板を除外する。路肩上では路肩メッシュの断面を使い、外側は地形へ接地させる。草丈・株間・種類は現地測量値ではない。

配置検査では56,098株、うち路肩断面上31,654株、道路端からの最小距離0.59mだった。近距離75三角形、遠距離9三角形の共有形状を使い、45m付近で区画ごとに表示を切る。

固定視点2,288m・3,400m・4,560mのSwiftShader計測では、描画三角形数は約113万→112万、257万→253万、253万→248万だった。呼び出し数は213→217、530→531、474→471回だった。各24フレームの参考値で、XR実機性能は未確認。

```sh
node scripts/verify-roadside-grass.mjs
node scripts/measure-local-render.mjs --diagnose
```

区画境界付近の非森林区画への配置を見直した。建物等の除外を加えない配置比較では、非森林区画と樹冠の余裕が重なる林内樹木が10本から0本、遠景を含む森林樹木が187本から0本、非森林区画内の道路脇の草が720株から0株になった。植生図の位置精度と調査年には限界があり、現地の個体位置は未確認。

## 静岡県のオルソ画像による沿道樹木

[静岡県 VIRTUAL SHIZUOKA 中・西部点群データ](https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw)の2021年オルソ画像（CC BY 4.0）を参照した。暫定道路中心線の左右5.5〜22mを0.5m格子へ写し、緑色の割合と周囲に対する局所的な明るさから樹冠候補を抽出した。世界座標で4.8m以上離れた候補4,361点を使用する。植生区画・道路・建物・駐車場などの除外後に配置する。

樹冠候補は個々の樹木の測量位置ではなく、草地や影の誤判定、樹冠と幹のずれがあり得る。樹種は植生図を優先し、未分類地の樹種・樹高は推定する。道路際の樹冠は舗装上に張り出す場合があるが、幹は舗装端から0.85m以上離す。既存の遠景樹林と道路高は維持する。

```sh
# Pillow、numpy、pyproj、mapbox-vector-tile、shapely が必要
python3 scripts/extract-shizuoka-canopy.py --cache /path/to/ortho-cache --output /tmp/aerialCanopyData.ts --fetch
# 取得済みデータだけで再生成
python3 scripts/extract-shizuoka-canopy.py --cache /path/to/ortho-cache --output /tmp/aerialCanopyData.ts
node scripts/verify-aerial-canopy.mjs
```

画像自体はワールドやリポジトリに収録しない。ローカル画面は `/bench/?preview-aerial-marks=6000` で確認できる。

### 樹冠の横幅

同じ画像で候補の周囲を16方向に照合し、緑の明部が中心と外側の明るさの中間まで弱まる半径を求めた。沿道4,361候補のうち2,480点、外側6,304候補のうち3,782点で判定条件を満たした。明部の半径は樹冠そのものの実測半径ではない。樹冠の横幅の補正係数を0.88〜1.18に抑え、判定できない候補は従来の幅を維持する。樹高と幹位置は維持し、広がる候補は道路・建物・架空線などの離隔を保守的に検査する。

```sh
# numpy、Pillow、pyproj が必要。取得済み画像のみを使う
python3 scripts/derive-canopy-crown-widths.py --cache /path/to/ortho-cache --check
node scripts/verify-canopy-crown-widths.mjs
```

### 道路から奥の樹冠

同じ2021年オルソ画像の左右27〜57mで樹冠候補を追加した。片側ごとに24〜60mの画像が揃う20m区間を判定し、照合できた区間の林内推定配置を置き換える。画像が揃わない区間と範囲外は従来の推定配置を使う。植生図・土地利用・道路・建物等との離隔を検査する。抽出した6,304候補のうち、道路と建物等の検査を通る候補は5,349点だった。架空線との離隔によって実際の配置数はさらに減る。

樹冠の明暗から得た候補で、幹位置・樹種・樹高は推定。樹木以外の緑地の誤判定や、撮影後の変化は未確認。元画像は同梱しない。

```sh
python3 scripts/extract-shizuoka-canopy.py --outer --cache /path/to/ortho-cache --output /tmp/outerCanopyData.ts
node scripts/verify-outer-canopy.mjs
```

### 県の点群による樹冠高

[静岡県 VIRTUAL SHIZUOKA 中・西部点群](https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw)の2021年LPオリジナル点群と地表格子を加工した。CC BY 4.0を選択した。対象24図郭と取得元は [一覧](data/shizuoka-canopy-height-sources.json) に記録した。

各図郭の点番号を32区間に分け、各区間の先頭12,000点を取得する。原点群の非地表点のうち、候補位置の半径1.6m以内に8点以上ある場合に、標高の90百分位から0.5m地表格子の補間値を引く。異なる点番号群で各4点以上あるときは、両群の90百分位の差が4mを超える候補を除く。地表点と格子の照合も行う。点の偏り、近隣の樹冠や建物、斜面、候補位置と座標変換の誤差が残るため、個体の実測樹高とは扱わない。

高さは推定値として樹形の縦方向に反映する。横幅と幹位置を維持し、元の樹形に対する縦倍率は0.83〜1.68倍に抑える。条件を満たさない候補は従来の推定を維持する。架空線との余裕は補正後の樹高も使って確認する。

```sh
# numpy、pyproj、scipy が必要。初回取得は --fetch を付ける。
python3 scripts/extract-shizuoka-canopy-heights.py --las-cache /path/to/las-samples --grid-cache /path/to/grid-cache --fetch
python3 scripts/extract-shizuoka-canopy-heights.py --las-cache /path/to/las-samples --grid-cache /path/to/grid-cache --check
node scripts/verify-shizuoka-canopy-heights.mjs
```

非圧縮ZIPは部分取得する。Deflate圧縮の図郭は展開のため原本の圧縮データ全体を読み込む。今回の圧縮図郭7件の合計は約1.25GBだった。沿道1,806候補、外側2,720候補に高さを推定した。通常のワールド実行とローカル検証では取得しない。

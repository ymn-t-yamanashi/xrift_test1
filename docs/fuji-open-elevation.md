# 富士山の遠景と公開標高

富士山剣ヶ峯付近を原点に、静岡県・山梨県の航空レーザ解析由来の公開標高を使用する。

- [産総研 シームレス標高タイル仕様 v2](https://tiles.gsj.jp/tiles/elev2/index.html)の `shizuoka` と `yamanashi`
- 元データは[静岡県 VIRTUAL SHIZUOKA](https://www.pref.shizuoka.jp/machizukuri/1049255/1052183.html)と[山梨県・林野庁加工データ](https://www.geospatial.jp/ckan/dataset/rinya-yamanashi-maptiles)。林野庁の加工データのメタデータには CC BY と記載されている。静岡県は CC BY 4.0。
- [産総研の利用条件](https://gbank.gsj.jp/seamless/elev/)と[CC BY](https://creativecommons.org/licenses/by/)に従い、ワールドに出典と加工を表示する。

## 加工と限界

剣ヶ峯の座標を基準に、東・南方向へ最大半径14kmの格子を作る。中心から東西・南北各1kmの範囲は50m間隔、各3kmまでは100m間隔、その外は200m間隔で標本化する。ズーム12の可逆タイルから標高を復号し、双線形補間後に0.5m単位へ丸める。座標の距離換算は近似で、格子値は現地測量値そのものではない。

2県の公開範囲の継ぎ目に残る欠損のうち、半径13km以内の16点は600m以内の周辺値から距離の二乗の逆数で補間した推定値。標高の有効取得は静岡県24,156点、山梨県7,534点。外側の欠損セルは描画しない。

表示時は標高からワールドの基準73.09mを引き、遠方投影で方位と見かけの高さを調整する。半径10.5〜13kmで山麓を地平線下へ沈め、端を隠す。雪線、色、大気による霞、斜面の陰影は推定で、観測日の積雪分布を示さない。山頂の格子最大値は3763m。剣ヶ峯の公称標高3776mとの差には標本化等が含まれる。

## 再生成

Pillow を利用できる環境で実行する。タイルはOSの一時ディレクトリに保存する。実行中のワールドは外部タイルに接続しない。

```sh
uv run --no-project --with pillow python scripts/extract-fuji-elevation.py --fetch
uv run --no-project --with pillow python scripts/extract-fuji-elevation.py
node scripts/verify-fuji-landscape.mjs
```

ローカル検証の `/bench/?preview-fuji=1` は山体を確認するため視点を道路より250m高くする。通常の道路視点で見える範囲は周辺の地形・樹木に左右される。

## 描画面の簡略化

山頂から3km以内と欠損付近の元格子を保持する。外側では高さと頂点色の差が小さい区画を統合し、細かい区画との境界に元の辺の中点を残す。元格子の被覆を維持したまま、三角形は57,400から41,800へ減少した。

元の三角形と簡略面の交差領域を照合した最大高さ差は18.00m、線形色空間での最大チャンネル差は0.0153だった。高さ差は富士山の元座標での値で、遠方投影時には縮尺に応じて小さくなる。標高データ自体は維持する。XRift実機性能は未確認。

`node scripts/verify-fuji-landscape.mjs` で面の向き、全域の被覆、高さ・色の差を検査する。

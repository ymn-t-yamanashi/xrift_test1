# 伊豆半島の遠景

静岡県の [VIRTUAL SHIZUOKA](https://www.pref.shizuoka.jp/machizukuri/1049255/1052183.html) と神奈川県の公開点群由来の標高を、産総研の[シームレス標高タイル仕様](https://tiles.gsj.jp/tiles/elev2/index.html)に従い使用した。出典は静岡県・神奈川県・産総研、CC BY（静岡県は[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)）。

国土交通省 [国土数値情報 N03（2025年行政区域）](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N03-2025.html)で海と陸の欠測を区別した。[W09（2005年湖沼）](https://nlftp.mlit.go.jp/ksj/jpgis/datalist/KsjTmplt-W09.html)の芦ノ湖面は属性の725mを使用した。両データは[公共データ利用規約1.0](https://nlftp.mlit.go.jp/ksj/other/agreement.html)に基づき加工した。

伊豆半島と北側の山地を250m格子に標本化した。標高は0.5m単位で保存する。陸上の欠測73点は1km以内の公開標高から補間し、補間点の番号を保存する。根拠が不足する欠測は面を生成しない。海岸の接続は格子による近似で、海岸線や植生の現地測量を示さない。格子外周6kmは地平線下へ移行させる。色と陰影は景観用の近似。

カメラからの方位と仰角を保ち、地球の曲率を考慮して遠景を描画範囲内に投影する。海面の地平線もカメラの高さに合わせて投影する。道路・周辺地形の標高は変更しない。天候、霞、潮位の実測や伊豆全域の建物・植生は含まない。

```sh
uv run --no-project --with pillow python scripts/extract-izu-elevation.py --fetch
node scripts/verify-izu-landscape.mjs
```

`docs/data/izu-land-mask.json` は N03 の静岡・神奈川・山梨・東京のZIP、`docs/data/ashi-lake-boundary.json` は W09 のZIPから再生成できる。

```sh
uv run --no-project --with shapely --with numpy python scripts/derive-izu-land-mask.py --directory /path/to/n03
python3 scripts/derive-ashi-lake.py --input /path/to/W09-05.zip
```

`--fetch` は不足する公開タイルだけを取得する。通常のワールド実行と検証では外部取得を行わない。ローカルの遠景確認は `/bench/?preview-izu=1` を使う。検証用視点は道路から250m上げている。

## 区画描画と遠クリップ

元の三角形を29区画に分け、頂点と色のバッファを共有する。通常視点では投影後の視錐台の側面から完全に外れる区画だけを除外する。曲率の上下限を使い、遮蔽を判断できない区画は残す。XRと非透視カメラでは全体メッシュを使う。XRでは描画直前に更新されたカメラ位置を投影に反映する。

遠クリップ距離とワールド縮尺に合わせて投影距離を制限し、方位と仰角を維持する。モバイル処理でも共有頂点を複製しない。区画の全三角形の対応と、複数視点で除外した面の投影位置を `node scripts/verify-izu-landscape.mjs` で検証する。XR実機での両眼表示は未確認。

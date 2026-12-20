# 静岡市の公開建物モデル

国土交通省の [Project PLATEAU](https://www.mlit.go.jp/plateau/) で公開されている[静岡市（2023年度）](https://www.geospatial.jp/ckan/dataset/plateau-22100-shizuoka-shi-2023)のCityGMLを加工した。著作権は静岡市に帰属する。[PLATEAU利用条件](https://www.mlit.go.jp/plateau/site-policy/)では個別表記のないデータに公共データ利用規約1.0を適用し、CC BY 4.0での利用も認めている。[公式FAQ](https://www.mlit.go.jp/plateau/faq/)はデータ利用の手続き不要と案内している。出典と加工の表示をワールド内に設けた。

道路中心線から110m以内の建物を抽出した。LOD0の建物外形または屋根外形を水平面に変換し、LOD1立体の標高範囲からモデルの高さを求めた。属性の `measuredHeight` と立体の高さが異なる例があるため、描画する立体と同じ形状の高さを使用する。LOD1には概略の高さも含まれ、現地の実測高を保証しない。屋根外形には軒の張り出しを含む場合がある。

90件を抽出し、道路・塔・駐車場との干渉を除いた89件を表示する。重なるOSM外形を除き、PLATEAUで補えない11件を[OSM](osm-buildings.md)から使用する。窓、入口、色、屋上縁、基礎の目地と地形への接続は推定で生成する。OSM補完建物の高さは従来の推定値を使う。

PLATEAUのLOD1立体の最小標高も保存する。道路縦断と同じ起点標高と起終点補正でワールド高さに換算し、建物底面の配置の参考にする。地形の高い側に合わせて底面を置くと建物全体が持ち上がるため、換算値が低い場合は最大1.5mかつ半階分まで地形への重なりを許す。底面が地表から浮かないよう上限を設け、屋上高さはLOD1の高さを維持する。換算には推定道路縦断の補正が含まれ、現地の床面標高や建物周囲の地盤高を保証しない。道路・地形の形状は変更しない。

CityGMLの `usage` は[建物用途コード一覧](https://www.mlit.go.jp/plateaudocument01-01/Contents/%E3%82%B3%E3%83%BC%E3%83%89%E3%83%AA%E3%82%B9%E3%83%88/Building_usage.html)に対応する公開属性として保存する。用途が住宅（411）または店舗等併用住宅（413）で、矩形に近い小規模な建物に限り、切妻または寄棟の屋根を推定する。屋根形状は現地確認値ではない。頂部はLOD1の高さに合わせ、該当しない建物は従来の屋上形状を維持する。

外壁には4m周期の手続き生成テクスチャを使い、細かな粒と薄い雨筋を加えた。窓には上部の空色、窓台の前縁、大きな複数階建物には階境界の薄い帯を加えた。外壁の材質、窓の反射色、帯の形状は推定表現。実際の建物の仕上げや窓配置は未照合。ローカルの建物視点とUV・色・接地の検査で確認した。

```sh
python3 scripts/extract-plateau-buildings.py
# 取得済みの対象CityGMLを使う場合
python3 scripts/extract-plateau-buildings.py --gml-directory /path/to/gml
node scripts/verify-mapped-buildings.mjs
```

取得時は約114GBのZIPから対象図郭だけをHTTP Rangeで読み、システムの一時ディレクトリに保存する。通常の実行と検証では外部データを取得しない。ローカルの確認視点は `/bench/?preview-building=1`。

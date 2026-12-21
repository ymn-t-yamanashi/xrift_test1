# 静岡市の公開建物モデル

国土交通省の [Project PLATEAU](https://www.mlit.go.jp/plateau/) で公開されている[静岡市（2023年度）](https://www.geospatial.jp/ckan/dataset/plateau-22100-shizuoka-shi-2023)のCityGMLを加工した。著作権は静岡市に帰属する。[PLATEAU利用条件](https://www.mlit.go.jp/plateau/site-policy/)では個別表記のないデータに公共データ利用規約1.0を適用し、CC BY 4.0での利用も認めている。[公式FAQ](https://www.mlit.go.jp/plateau/faq/)はデータ利用の手続き不要と案内している。出典と加工の表示をワールド内に設けた。

道路中心線から110m以内の建物を抽出した。LOD0の建物外形または屋根外形を水平面に変換し、LOD1立体の標高範囲からモデルの高さを求めた。属性の `measuredHeight` と立体の高さが異なる例があるため、描画する立体と同じ形状の高さを使用する。LOD1には概略の高さも含まれ、現地の実測高を保証しない。屋根外形には軒の張り出しを含む場合がある。

90件を抽出し、道路・塔・駐車場との干渉を除いた89件を表示する。重なるOSM外形を除き、PLATEAUで補えない11件を[OSM](osm-buildings.md)から使用する。窓、入口、色、屋上縁、基礎の目地と地形への接続は推定で生成する。OSM補完建物の高さは従来の推定値を使う。

PLATEAUのLOD1立体の最小標高も保存する。道路縦断と同じ起点標高と起終点補正でワールド高さに換算し、建物底面の配置の参考にする。地形の高い側に合わせて底面を置くと建物全体が持ち上がるため、換算値が低い場合は最大1.5mかつ半階分まで地形への重なりを許す。底面が地表から浮かないよう上限を設け、屋上高さはLOD1の高さを維持する。換算には推定道路縦断の補正が含まれ、現地の床面標高や建物周囲の地盤高を保証しない。道路・地形の形状は変更しない。

CityGMLの `usage` は[建物用途コード一覧](https://www.mlit.go.jp/plateaudocument01-01/Contents/%E3%82%B3%E3%83%BC%E3%83%89%E3%83%AA%E3%82%B9%E3%83%88/Building_usage.html)に対応する公開属性として保存する。用途が住宅（411）または店舗等併用住宅（413）で、矩形に近い小規模な建物に限り、切妻または寄棟の屋根を推定する。屋根形状は現地確認値ではない。頂部はLOD1の高さに合わせ、該当しない建物は従来の屋上形状を維持する。

業務・商業・宿泊・公共施設と、面積350m²以上かつ高さ6.5m以上の用途不明建物の外壁には、型枠目地と雨筋を弱く表現した共有テクスチャを使う。用途と規模は公開属性を参照し、外壁の材質・目地・汚れは推定する。屋根・基礎・住宅には従来の仕上げを使用する。外壁に沿った距離で模様の尺度を保ち、建物の外形・高さ・衝突面は維持する。

256×256の共有テクスチャを1枚追加した。ローカルの固定視点2,288m・3,400m・4,560mでは、三角形数は同じで描画呼び出しが各1回増えた。Chromeの短時間ソフトウェア描画ではFPSは2.28→1.80、1.53→1.52、1.74→1.74だった。各3フレームの参考値で、実機性能は未確認。外壁の表示は `/bench/?preview-building=1` で確認できる。

公開用途が業務・商業・宿泊・公共施設で、面積250m²以上、高さ6.5m以上の複数階建物には、平屋根の階段室と換気設備を推定配置する。屋根の外周から0.8m以上離し、凹形の外形では外周を横切る設備を除く。3棟に9基を配置した。設備の有無・位置・寸法は公開モデルに含まれない推定で、外壁高さと地形は維持する。設備の頂部はLOD1の屋根面から最大1.8m上に出る。ローカルでは `/bench/?preview-rooftop=1` から `3` で確認できる。

`node scripts/verify-building-rooftop.mjs` で対象条件、屋根内への収まり、回転時の配置と凹形屋根を検証する。

屋根の法線を上向きにそろえ、太陽光の影の補正を調整した。ローカルの屋上視点で面に出ていた縞状の影が軽減することを確認した。影の補正はワールド全体に適用される。

`node scripts/verify-building-facade-surface.mjs` と `node scripts/verify-mapped-buildings.mjs` で模様の周期、材質の割当て、外壁に沿った模様の尺度を検証する。

### 斜面の建物入口

面積50m²以上の建物では、外壁に沿って地表と一階床の高さを調べ、道路に近い位置に入口を推定する。地表との段差がある場合は踊り場と階段を置き、道路・隣接建物との余裕を確認する。地表まで接続できる候補がない建物には入口を置かない。

60入口のうち43箇所に階段を配置した。入口と階段の位置・寸法は推定で、PLATEAUの公開属性に入口位置は含まれていない。外形、屋根高、道路と地形は維持した。

`node scripts/verify-building-entrances.mjs` で接地、段差、道路と建物との余裕を検証する。

4段以上の入口階段16箇所に両側の手すりを追加した。直径44mmの上部材と直径50mmの支柱を段の内側へ配置し、踊り場から最下段まで接続する。形状は建築表現用の推定で、現地の手すりの有無や寸法は未確認。建物の衝突面にも含める。`/bench/?preview-entrance=1` でローカル表示を確認できる。

外壁には4m周期の手続き生成テクスチャを使い、細かな粒と薄い雨筋を加えた。窓には上部の空色、窓台の前縁、大きな複数階建物には階境界の薄い帯を加えた。外壁の材質、窓の反射色、帯の形状は推定表現。実際の建物の仕上げや窓配置は未照合。ローカルの建物視点とUV・色・接地の検査で確認した。

```sh
python3 scripts/extract-plateau-buildings.py
# 取得済みの対象CityGMLを使う場合
python3 scripts/extract-plateau-buildings.py --gml-directory /path/to/gml
node scripts/verify-mapped-buildings.mjs
```

取得時は約114GBのZIPから対象図郭だけをHTTP Rangeで読み、システムの一時ディレクトリに保存する。通常の実行と検証では外部データを取得しない。ローカルの確認視点は `/bench/?preview-building=1`。

## 県の点群で照合した屋根

静岡県 [VIRTUAL SHIZUOKA 2021](https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw) の点群を CC BY 4.0 で利用した。既存の抽出点から建物外形内の地表以外の点を選び、PLATEAU の底面標高と高さを基準に屋根平面を照合した。点群の分類6には建物以外も含まれる。2021年の点群と2023年度の建物外形には時期や位置の差があり、屋根の全面を測量した結果ではない。

2m区画を交互に学習用と照合用に分け、点の分布と高さの差を検査した。照合できた2棟のうち1棟は平屋根、1棟は傾斜平面を使用する。照合点の誤差80%点はそれぞれ0.162m、0.301mで、傾斜平面の95%点は1.605m。屋根設備や複数の屋根面は再現していない。建物基準高さへの換算には既存の地形への配置補正を使用する。その他の建物は従来の表現を維持する。詳細は[照合結果](data/shizuoka-building-roofs.json)を参照。

```sh
PYTHONDONTWRITEBYTECODE=1 uv run --no-project --with numpy --with scipy --with pyproj --with 'shapely>=2.1' python scripts/derive-shizuoka-building-roofs.py --las-cache /path/to/cache --fetch
PYTHONDONTWRITEBYTECODE=1 uv run --no-project --with numpy --with scipy --with pyproj --with 'shapely>=2.1' python scripts/derive-shizuoka-building-roofs.py --las-cache /path/to/cache --check
node scripts/verify-mapped-buildings.mjs
```

`--fetch` は不足する点群標本を取得する。ワールド実行時の外部接続はない。

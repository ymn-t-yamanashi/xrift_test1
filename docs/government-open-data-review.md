# 日本平の再現に使う官公庁データ

## 静岡県の森林計画図と森林簿

[令和8年度静岡森林計画図](https://opendata.pref.shizuoka.jp/dataset/12826.html)と[令和8年度森林簿](https://opendata.pref.shizuoka.jp/dataset/12830.html)は、静岡県の公開カタログでCC BYと表示されている。2026年3月末時点の民有林情報で、計画図のKEY1を森林簿のKEY1に対応させる。出典と加工の表示が必要。

暫定ルートから320m以内に図形1,604件、異なるKEY1が1,445件あり、森林簿の1,604行と対応した。155個のKEY1には複数の樹種コードがある。単一コードのKEY1は「その他広」557件、ヒノキ356件、アカマツ243件など。件数は区画コードの数で、樹木の本数ではない。県の[利用案内](https://www.pref.shizuoka.jp/sangyoshigoto/ringyo/shinrinkeikaku/1026825.html)によると森林計画情報は間接調査に基づき、現況と異なる場合がある。

既存の環境省植生図と重ねると、ヒノキ区画にも広葉樹分類と重なる部分があった。両資料の年代、区画境界、分類が異なるため、樹種の現地確定には使わない。今回の照合ではワールドの樹木配置・地形・高低差は変更していない。原本は同梱しない。

計画図ZIPを展開してSHP一式を同じ場所に置き、森林簿XLSXを取得した後、次で集計を再現できる。

```sh
uv run --no-project --with pyogrio --with shapely --with pyproj --with openpyxl python scripts/audit-shizuoka-forest-plan.py --plan /path/to/plan.shp --ledger /path/to/ledger.xlsx
```

単一の樹種コードがアカマツの区画を抽出し、既存の植生図で針葉樹に分類された場所の樹冠形状と色の選択に使用する。区画を1mで簡略化し、境界から4m以内では従来の分類を使う。森林簿は区画単位の間接調査で、個々の木がアカマツと確定したわけではない。樹木の位置・高さ・地形は維持する。

10m格子の照合では、既存の針葉樹分類の1,163地点でアカマツ表示に切り替わり、211地点は既存分類と一致した。格子の地点数は樹木の本数を示さない。

```sh
uv run --no-project --with numpy --with pyogrio --with shapely --with pyproj --with openpyxl python scripts/extract-shizuoka-pine-stands.py --plan /path/to/plan.shp --ledger /path/to/ledger.xlsx
node scripts/verify-shizuoka-pine-stands.mjs
```

[静岡県森林資源解析データ](https://www.geospatial.jp/ckan/dataset/shizuoka-keikaku)には航空レーザ由来の単木ポイントもある。[利用者案内](https://www.pref.shizuoka.jp/sangyoshigoto/ringyo/shinrinkeikaku/1026825.html)と公開目録の解析範囲ポリゴンを確認した。今回の暫定ルート中心線との交差は0件で、最短距離は約15.2kmだった。この解析の単木情報は日本平の樹木位置として採用していない。

南側の海岸は国土交通省の[行政区域データ2025年版](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N03-2025.html)（CC BY 4.0）の陸側境界を利用した。既存の標高格子を切り抜き、境界を推定海面高へ接続した。加工と検証方法は[標高照合](shizuoka-open-elevation.md)に記載する。海岸線専用のC23は公式ページで非商用とされているため採用していない。

| 公開元 | 用途と確認結果 |
| --- | --- |
| [静岡県 VIRTUAL SHIZUOKA](https://www.pref.shizuoka.jp/kensei/pr/johoshi/kenmin/1052649/1056222/1056224.html) | 県の公開点群と地表・オルソ画像を地形と道路の照合に使用。出典と精度は [標高](shizuoka-open-elevation.md)、[道路](government-road-data.md) に記録。 |
| [国土交通省 国土数値情報](https://nlftp.mlit.go.jp/ksj/) | [土地利用細分メッシュ](land-use-open-data.md)を地表色と林冠の配置に使用。[バス停留所](bus-stops-open-data.md)を参考位置に使用。年度と利用条件は各資料に記録。 |
| [静岡市のオープンデータ](https://www.city.shizuoka.lg.jp/s7594/s006640.html) | 市のカタログ、統合型GIS、3D都市モデルの公開案内を確認。個別データの利用条件と日本平の収録範囲を確認できたものから採用する。今回の林冠には使用していない。 |

土地利用の森林区分は約100m単位の判読結果。樹木の位置、樹種、本数は推定として扱う。個別許諾が必要な資料は使用しない。

## 静岡市の休憩施設とバリアフリーマップ

静岡市の[道路休憩施設](https://data.bodik.jp/ja/dataset/221007_1615966096)と[バリアフリーマップ](https://data.bodik.jp/ja/dataset/221007_barrier-free-map)のCSVを、指定開始地点から山頂駐車場入口までの暫定中心線と照合した。両カタログのライセンス表示はクリエイティブ・コモンズ 表示。出典は静岡市。道路休憩施設は21件すべてに有効座標があり、100m以内は0件。最寄りの大浜海岸駐車場も約3.79km離れていた。

バリアフリーマップは704行中506行で座標が有効だった。100m以内は日本平夢テラスの1件で、モデル距離約6,702mの中心線から約61m。施設の代表点は入口や道路接続点の測量座標ではないため、道路線形・山頂駐車場入口・標高を変更していない。道路休憩施設の掲載有無から待避所の有無は判断できない。座標は局所平面近似による距離で、歩行距離ではない。

CSVを各カタログから取得後、次のコマンドで照合できる。原本は同梱せず、実行時に外部通信は行わない。

```sh
python3 scripts/audit-shizuoka-city-facilities.py --input /path/to/city-shizuoka-public-toilet.csv
python3 scripts/audit-shizuoka-city-facilities.py --input /path/to/shizuoka-city-barrier-free-map.csv
```

## 道路照明の追加調査

静岡県の[道路照明灯オープンデータ](https://opendata.pref.shizuoka.jp/dataset/fuji-163.html)は、県が管理する照明灯の位置をCC BYで公開している。2023年10月更新のCSV全11,087行のうち、座標が有効な10,768行を暫定ルートの隣接点間と照合した。30m以内は0件、最寄りは約11.87km離れた県道上だった。距離は局所平面近似で、ルートも暫定値。市管理の照明は収録対象外のため、静岡側に照明が存在しないことは示さない。このCSVからワールドの照明位置は追加しない。

静岡市の[道路トンネル個別施設計画](https://www.city.shizuoka.lg.jp/documents/1338/dourotonnerukobetsu202603.pdf)は、日本平隧道を延長75m、1963年建設、矢板構造と記載する。照明設備設置は計画上の記載で、完成状況や灯具の位置は確認できない。ワールドではユーザー指示により灯具・点光源を配置しない。2025年の市の[専門委員会資料](https://www.city.shizuoka.lg.jp/documents/51642/siryou_3.pdf)では、夜間利用のための道路照明に要望がある一方、当時は設置予定がなく、隧道内は予算次第と説明している。路肩の街灯配置を確定する根拠には使わない。

県CSVは必要な場合だけ公開ページから取得し、次のコマンドでローカル照合する。ワールドと通常の検証では外部取得を行わない。

```sh
python3 scripts/audit-shizuoka-road-lights.py --input /path/to/照明灯.csv
```

## 公開資料の再調査

県の[中・西部点群データ](https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw)には道路周辺を車両計測したMMSもある。公開目録はCC BY 4.0とODbLの二重ライセンスを明記する。MMS索引の[ズーム13の該当タイル](https://gic-shizuoka.s3.ap-northeast-1.amazonaws.com/2022/p/Vectortile2025/MMS22/13/7246/3245.pbf)を確認した。現行ルートを5m間隔で投影した線と6図郭の交差は0件、最短距離は概算791mだった。図郭の範囲による照合で、現地の計測範囲を保証しない。今回はMMSを道路形状や設備位置に使用しない。

- 静岡県の [VIRTUAL SHIZUOKA](https://virtualshizuokaproject.my.canva.site/) は、航空レーザと移動車両計測による点群、地表、オルソ画像などを CC BY 4.0 で公開している。静岡市周辺の点群公開例は [産総研の公開ページ](https://tiles.gsj.jp/tiles/pcpng/shizuokaCity/index.html) で確認できる。現行の標高・道路照合には県の公開データを使用済み。出典、加工方法、推定範囲は [標高照合](shizuoka-open-elevation.md) と [道路照合](government-road-data.md) を参照する。
- 国土地理院の [基盤地図情報](https://service.gsi.go.jp/kiban/app/help/) は 1m・5m・10m の標高モデルを提供する。測量成果の複製・使用に申請が必要となる場合があるため、今回は地形への追加利用を見送る。
- 国土交通省の [PLATEAU 静岡市 2023年度版](https://www.geospatial.jp/ckan/dataset/plateau-22100-shizuoka-shi-2023) は道路・地形などのモデルを含む。日本平の道路区域と建物は既に[道路区域](plateau-road-areas.md)と[建物](plateau-buildings.md)に記した範囲で使用している。

## 山頂駐車場の照合

静岡県 [VIRTUAL SHIZUOKA 中・西部点群データ](https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw)の2021年オルソ画像を参照した。出典は静岡県、[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)。0.2m画素の画像を座標格子に重ね、区画線の位置を概算した。画像原本は同梱しない。2021年以降の変更と線幅の実測値は未確認。

舗装の外形には [OpenStreetMap の駐車場外形](https://www.openstreetmap.org/way/128836653)を使用した。© OpenStreetMap contributors、[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)。県画像と外形を照合し、約5,203m²の外形をワールド座標へ変換した。面積は公開外形からの計算値。舗装高と進入口の接続は既存の地形・道路高に合わせた推定で、現地測量値ではない。区画線と舗装上の歩行衝突面をローカルで確認する。

```sh
python3 scripts/extract-summit-parking.py
node scripts/verify-summit-parking.mjs
```

取得済みのOSM XMLを使う場合は `--input /path/to/way-full.xml` を指定する。通常のワールド実行時と検証時に外部データを取得しない。

## PLATEAU の収録範囲

[静岡市の整備資料](https://www.mlit.go.jp/toshi/daisei/content/001767383.pdf#page=143)では、道路LOD1の対象は静岡都市計画区域、整備面積は234.9km²とされる。対象区間の収録は既存の[道路区域抽出](plateau-road-areas.md)で照合済み。道路LOD1には車道・歩道の区別や高さがないため、区画線や路面高の根拠には用いない。

## 山頂駐車場の描画面の軽量化

公開外形と地形高を維持し、舗装の三角形を高さの変化に合わせて分割する。共有辺は隣接面でも分割する。平坦な部分の辺は最大6mとし、辺と面の高さの補間差を調べ、差が1.5cmを超える部分を細分化する。1.5m以下の面は従来と同じ細かさを上限とする。区画線と歩行衝突面は同じ舗装面を参照する。

従来の最大辺長1.5mの舗装上面17,136面に対し、外周を含む新しい面は5,927面。0.5m間隔の20,810地点で従来面との差は最大1.53cm、95%点0.80cmだった。全連続面の最大差や現地の測量精度を示す値ではない。地形や道路の高低差は維持する。分割の判定により初期生成の処理は増える。XRift実機の描画性能は未計測。

```sh
node scripts/verify-summit-parking-simplification.mjs
```

## 農林水産省の筆ポリゴン

[筆ポリゴンデータ（2026年度公開）](https://www.maff.go.jp/j/tokei/census/shuraku_data/2025/mb/index.html)の静岡県分を使用した。[利用規約](https://www.maff.go.jp/j/tokei/porigon/attach/pdf/hudeporidl-1.pdf)は出典表示と加工の明記を求め、商用利用も認めている。ワールドの出典欄に提供元と加工内容を表示する。

公開データの区画をルートから320m以内で抽出し、1mで簡略化して0.5m単位のモデル座標に変換した。306区画のうち田は5区画。畑の作物は区別できないため、茶畑の位置は確定しない。画像由来の樹冠と道路・地形の高さは維持し、手続き生成の林内樹木だけを農地内で抑え、境界の外側4mで徐々に通常の配置へ戻す。比較検査では農地内の追加樹木候補92本が除外された。

筆ポリゴンは空中写真等の目視判読に基づき、現地測量や権利境界の確認は行われていない。区画の形状や地目は現況と異なる場合がある。農地の実際の作物、個々の樹木位置、茶畝の向きは未確認。

```sh
# 静岡県の分割ZIPを番号順に結合して展開した FlatGeobuf を指定する
uv run --no-project --with pyogrio --with shapely --with pyproj python scripts/extract-maff-farmland.py --input /path/to/MB0001_2026_2025_22.fgb --check
node scripts/verify-maff-farmland.mjs
```

[国土数値情報の河川データ](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-W05.html)は非商用の利用条件が示されているため、ワールドには採用していない。[静岡市河川水路網図](https://opendata.pref.shizuoka.jp/dataset/12310.html)はカタログにCC BYとあるが、案内先を取得できず形状を照合できなかった。

# 日本平の再現に使う官公庁データ

| 公開元 | 用途と確認結果 |
| --- | --- |
| [静岡県 VIRTUAL SHIZUOKA](https://www.pref.shizuoka.jp/kensei/pr/johoshi/kenmin/1052649/1056222/1056224.html) | 県の公開点群と地表・オルソ画像を地形と道路の照合に使用。出典と精度は [標高](shizuoka-open-elevation.md)、[道路](government-road-data.md) に記録。 |
| [国土交通省 国土数値情報](https://nlftp.mlit.go.jp/ksj/) | [土地利用細分メッシュ](land-use-open-data.md)を地表色と林冠の配置に使用。[バス停留所](bus-stops-open-data.md)を参考位置に使用。年度と利用条件は各資料に記録。 |
| [静岡市のオープンデータ](https://www.city.shizuoka.lg.jp/s7594/s006640.html) | 市のカタログ、統合型GIS、3D都市モデルの公開案内を確認。個別データの利用条件と日本平の収録範囲を確認できたものから採用する。今回の林冠には使用していない。 |

土地利用の森林区分は約100m単位の判読結果。樹木の位置、樹種、本数は推定として扱う。個別許諾が必要な資料は使用しない。

## 公開資料の再調査

- 静岡県の [VIRTUAL SHIZUOKA](https://virtualshizuokaproject.my.canva.site/) は、航空レーザと移動車両計測による点群、地表、オルソ画像などを CC BY 4.0 で公開している。静岡市周辺の点群公開例は [産総研の公開ページ](https://tiles.gsj.jp/tiles/pcpng/shizuokaCity/index.html) で確認できる。現行の標高・道路照合には県の公開データを使用済み。出典、加工方法、推定範囲は [標高照合](shizuoka-open-elevation.md) と [道路照合](government-road-data.md) を参照する。
- 国土地理院の [基盤地図情報](https://service.gsi.go.jp/kiban/app/help/) は 1m・5m・10m の標高モデルを提供する。測量成果の複製・使用に申請が必要となる場合があるため、今回は地形への追加利用を見送る。
- 国土交通省の [PLATEAU 静岡市 2023年度版](https://www.geospatial.jp/ckan/dataset/plateau-22100-shizuoka-shi-2023) は道路・地形などのモデルを含む。日本平の対象区間の収録範囲と個別データの条件は未確認のため、現行モデルへの置換には使用していない。

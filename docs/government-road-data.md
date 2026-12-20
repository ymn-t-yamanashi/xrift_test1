# 道路の公的データ調査

## 日本平公園の地形資料

静岡市の[日本平公園基本計画](https://www.city.shizuoka.lg.jp/s5392/s001444.html)と[改定専門委員会資料](https://www.city.shizuoka.lg.jp/documents/51642/siryou_3.pdf#page=23)を参照した。資料は公園内の台地が山頂から北・北東へ緩やかに下り、公園内の高低差を最大53m、平均斜度を約4度と説明している。道路全線の縦断勾配や高低差を示す数値ではない。

公園の景観を確認する参考情報として記録した。資料の図や写真は収録せず、道路の標高は既存の静岡県公開標高と推定縦断を維持する。

## 池田日本平線の交通センサス

[国土交通省の令和3年度全国道路・街路交通情勢調査](https://www.mlit.go.jp/road/census/r3/)の[静岡県箇所別基本表](https://www.mlit.go.jp/road/census/r3/data/csv/kasyo22.csv)から、市道池田日本平線の2区間を抽出した。出典の扱いは[国土交通省の利用条件](https://www.mlit.go.jp/link.html)に従い、ワールドのミニマップにも表示する。

| 区間番号 | 調査延長 | 車道幅員 | 車道部幅員 | 停車帯等幅員 上り・下り | 指定最高速度 |
|---|---:|---:|---:|---:|---:|
| 22701010010 | 6.5km | 6m | 7m | 0m・0m | 40km/h |
| 22701010020 | 0.8km | 7m | 8m | 0m・0m | 40km/h |

幅員は代表断面の値。個別の待避場の位置や不存在を示さない。既存の幅員と目視確認済みの40標識を、この抽出値に紐づけた。標識の位置は実景からの推定のまま。区間境界と幅員の適用範囲は[既存の照合記録](nihondaira-route-data-ledger.md)に記載する。

```sh
python3 scripts/extract-road-census.py
```

## 静岡県の道路台帳

[G空間情報センターの静岡県道路台帳](https://www.geospatial.jp/ckan/dataset/shizuoka-douro)はCC BY 4.0を案内している。道路中心線はMMS点群等から作成した3次元の線、道路標識は3D位置と標識番号等を含む。

2026年12月20日、同センターの[カタログAPI](https://www.geospatial.jp/ckan/api/3/action/package_show?id=shizuoka-douro)に記載された[道路中心線](https://gsic-opendata.s3.ap-northeast-1.amazonaws.com/local-gov/shizuoka/road-ledger/shizuoka-douro/shizuokadouro/dourochushinsen.zip)と[道路標識](https://gsic-opendata.s3.ap-northeast-1.amazonaws.com/local-gov/shizuoka/road-ledger/shizuoka-douro/shizuokadouro/dourohyoshiki.zip)を取得した。県管理道路のデータで、現行の徒歩コース外接矩形を1km拡張した範囲との重なりは、中心線73,951件、標識12,147件のいずれも0件だった。市道池田日本平線の線形・標識位置には採用していない。

取得時のZIPのSHA-256は中心線が `30cec95b5d674b8b22bc272c9d430c19098f8bf310b4d04a459bfc149ca6004f`、標識が `ea8842f914625d7794d9109cd8369916f0151e6a3dc73c968f230ad2d9f53e2e`。再照合にはPythonの `pyshp` と `pyproj` を使用する。

```sh
python3 scripts/audit-shizuoka-road-ledger.py --centerlines /path/to/dourochushinsen.zip --signs /path/to/dourohyoshiki.zip
```

## 山頂付近の沿道駐車場

[OpenStreetMapのway 428695747](https://www.openstreetmap.org/way/428695747)は駐車場として登録されている。ODbL 1.0の外形を座標変換し、既存地形に沿って舗装を描画した。路面材質は推定で、区画線・進入口・現況は未確認。待避場としては扱わず、既存ガードレールを維持する。現地の高低差も実測値ではない。

```sh
python3 scripts/extract-roadside-parking.py
node scripts/verify-roadside-parking.mjs
```

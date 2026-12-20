# 国土交通省の道路データとの照合

池田日本平線の交通センサス抽出と静岡県道路台帳の調査結果は[道路の公的データ調査](government-road-data.md)に記載する。

## 出典

- 国土交通省 [国土数値情報 道路データ（N13、2024年度）](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N13-2024.html)。使用条件は[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)。2026年12月20日取得。
- [幅員区分](https://nlftp.mlit.go.jp/ksj/gml/codelist/N13_RoadWidth.html)と[道路状態](https://nlftp.mlit.go.jp/ksj/gml/codelist/N13_RoadState.html)のコード表を参照した。
- 原典の国土地理院長承認番号は公開ページに記載されている。[国土地理院の二次利用案内](https://service.gsi.go.jp/onestop/navi/nav3/)と[国土数値情報利用規約](https://nlftp.mlit.go.jp/ksj/other/agreement_01.html)を参照。出典を表示し、加工したことを明記する。
- 取得ファイル `N13-24_5238_GEOJSON.zip` のSHA-256は `b484401c4f4ec4e7c227a98495bc2318d91023ea3d1671aabd3b3d8842a2fc73`。

## 照合結果

公開道路線形をワールド座標へ変換し、暫定中心線上の10m間隔と終点の700地点で照合した。市区町村道の通常部・橋・隧道から、進行方向との差が30度以内で30m以内の最寄り線分を選んだ。抽出した線分の端点と属性を[照合用CSV](data/mlit-road-reference.csv)に保存した。座標は加工値で、道路の実測精度を表す桁数ではない。

700地点で候補が得られ、中心線と候補線分の距離は中央値0.58m、95%点1.85mだった。幅員区分3（5.5m以上13m未満）は697地点、区分1（3m未満）は3地点だった。隧道属性の候補は5,690〜5,760mに8地点あり、既存の日本平隧道モデル（5,678〜5,753m）とおおむね重なる。

交差道路や並行道路を誤って選ぶ可能性がある。国土数値情報の公表する水平位置の標準偏差は25mで、上記は暫定線形と候補との相互距離を示す。現地測量精度の証明には使えない。区分1の候補と隧道端部は個別確認が必要なため、道路幅と隧道位置は変更していない。幅員区分から正確な車道幅・路肩幅・標高は確定できない。

静岡県の[VIRTUAL SHIZUOKA](https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw)では地表標高を既に[地形に活用](shizuoka-open-elevation.md)している。同データの車両計測軌跡も調べたが、取得した軌跡を間引いて照合した範囲では本経路上の軌跡を確認できなかった。軌跡の高さは路面高として採用していない。

## 再検証

```sh
python3 scripts/compare-mlit-road.py
# 公式ZIPを取得済みの場合にCSVを再生成
python3 scripts/compare-mlit-road.py --archive /path/to/N13-24_5238_GEOJSON.zip
```

通常の検証は保存済みCSVを使い、外部サービスへ接続しない。経路変更時は公式データから候補の選定も再実行する。

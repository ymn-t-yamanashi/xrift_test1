# 道路の公的データ調査

## 静岡側の路線名と区間

静岡県の[日本平・三保松原県立自然公園計画](https://www.pref.shizuoka.jp/_res/projects/default_project/_page_/001/017/650/nihondaira-kouenkeikaku.pdf#page=16)の表13は、日本平パークウェイを駿河区池田の県立自然公園境界から清水区馬走の日本平山頂までの主要車道として記載する。旧清水日本平パークウェイと日本平線は別路線として掲載されている。

静岡市の[令和7年2月市議会議案第47号](https://www.city.shizuoka.lg.jp/documents/55172/r72gatumaru2sasikae.pdf#page=96)は、市道池田日本平線の変更案に池田1773番3地先から馬走1515番5地内までのA区間と、草薙428番95地先から馬走1522番1地内までのB区間を記載する。公園境界と市道の起終点は定義が異なる。資料は路線名と対象範囲の照合に用い、地番から道路中心線や距離標の位置を確定しない。議案の議決・告示内容と現地の距離標起点は未確認。既存の道路線形と縦断は維持した。

## 山頂駐車場の区画線の表示

静岡県の2021年オルソ画像から概算した山頂駐車場の区画線に、道路と共通の手続き生成塗装テクスチャを適用した。線に沿って12m周期の摩耗模様を割り当て、日射と影を受ける材質に変更した。位置・幅・舗装高と衝突面は維持する。摩耗の分布は景観用の推定で、現地の測定値ではない。

`node scripts/verify-summit-parking.mjs` で線の高さと模様の距離尺度を検査する。ローカルの俯瞰は `/bench/?preview-summit-parking=1` で確認できる。

## 6.1km付近の白い路面表示

静岡県 VIRTUAL SHIZUOKA の2021年オルソ画像（CC BY 4.0）で、モデル駅程約6,081〜6,101mの路面に白い文字状の表示を確認した。明度差を抽出し、画像の画素を補間して路面の横断勾配に沿わせた。文字の内容は画像の解像度では判読できない。形状と位置は画像からの概算で、2021年以降の状態は未確認。道路の標高と衝突形状は維持した。

出典は[静岡県 VIRTUAL SHIZUOKA](https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw)の[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)。画像は同梱せず、加工した明部マスクを使用する。取得済みの画像キャッシュから `python3 scripts/extract-shizuoka-road-lettering.py --cache /path/to/ortho-cache --check` で照合できる。`node scripts/verify-aerial-road-lettering.mjs` で舗装端の余裕と路面との接続を検証する。

同じ県オルソ画像で約2,359〜2,378mにも白い文字状の表示を確認した。画像で明るく見える部分を抽出し、本線の横断勾配に沿わせた。文字の内容と2021年以降の状態は未確認。駅程と形状は画像からの概算で、路面高と衝突面は維持した。

## 山頂進入交差部の舗装と横断歩道

[静岡県 VIRTUAL SHIZUOKA](https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw)の2021年オルソ画像を加工し、山頂交差部の舗装外周と横断歩道2箇所をモデルに反映した。県の[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)を選択。画像から白線31本を読み取り、既存の縦断標高に接続した。舗装の高さは既存標高に基づく推定で、外周・白線の位置も画像からの概算。画像範囲の外側や2021年以降の変更は未確認。

[日本道路交通情報センターの交通規制オープンデータ](https://www.jartic.or.jp/service/opendata/)の静岡県2026年10月分で照合した。[利用規約](https://www.jartic.or.jp/d/opendata/riyou_kiyaku.pdf)のCC BY 4.0を選択。路線中心から30m以内に横断歩道の点データが2件あり、モデル駅程は約6,621mと6,665m。点は白線の輪郭を示さないため、配置形状には県画像を使用した。付近の最高速度40km/hの線データも確認したが、線の重なりだけでは個々の路面数字や標識の位置を確定できないため、既存表示は変更していない。

両側の仮想柵を統合舗装の外端から約2m離し、地形が舗装上に出ないよう局所的に調整した。柵の経路は歩行範囲を保つための推定で、現地設備の位置を示さない。

```sh
python3 scripts/audit-jartic-shizuoka.py --zip /path/to/typeD_shizuoka.zip
python3 scripts/derive-summit-road-surface.py --check
python3 scripts/derive-summit-crosswalks.py --check
node scripts/verify-summit-crosswalks.mjs
```

生成・照合には Shapely 2.1以上を使用する。取得済みZIPを指定し、実行時の外部通信は行わない。

## 山頂手前の白い導流帯と菱形

静岡県 VIRTUAL SHIZUOKA の2021年オルソ画像（CC BY 4.0）で、6,560〜6,600m付近の白い導流帯と、約6,569m・6,590mの菱形を確認した。導流帯の外周と斜線、菱形の中空部分を路面の横断勾配に沿わせた。位置・幅・間隔は画像からの概算で、樹冠に隠れた部分と2021年以降の状態は未確認。縦断と衝突形状は維持した。

出典は[静岡県の公開データ](https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw)。`node scripts/verify-summit-approach-markings.mjs` で塗装と舗装衝突面の余裕を確認する。

## 山頂手前の中央線

静岡県 VIRTUAL SHIZUOKA の2021年オルソ画像で、モデル駅程6,359〜6,560mの中央付近を照合した。6,359〜6,398mと6,463〜6,530mは白い連続線状の表示が見える。間の区間と6,530〜6,560mでは白い明部が断続的に見えるため、判読できた断片を配置し、従来の橙色線を省いた。

連続線候補50点の周囲0.5mとの明度差は中央値64.2、断片候補31点では53.0。塗装の摩耗や反射材の可能性があり、断片の種類は判別できない。線幅0.14m、横位置、区間端は画像からの概算。2021年以降の現況は未確認。道路線形と縦断標高を維持し、この区間の描画断面を最大0.2m間隔にして白線を路面に沿わせた。

出典は[静岡県 VIRTUAL SHIZUOKA](https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw)のCC BY 4.0を選択。画像は同梱しない。

```sh
python3 scripts/audit-shizuoka-ortho-summit-centerline.py --cache /path/to/ortho-cache
node scripts/verify-white-centerline.mjs
```

ローカル表示は `/bench/?preview-aerial-marks=6500` で確認できる。

## 5.1km付近の白い中央線

静岡県 VIRTUAL SHIZUOKA の2021年オルソ画像では、モデル駅程約5,112〜5,195mに白い連続線状の表示が見える。樹冠で隠れる部分は前後を接続し、線幅0.14m、モデル中心から正方向へ0.5mの位置で近似した。区間端・横位置・線幅は推定値で、現地寸法と2021年以降の状態は未確認。

白線を路面の横断勾配に沿わせ、中央頂部をまたぐ部分には頂点を追加した。道路線形・縦断・衝突形状は維持する。出典は[静岡県 VIRTUAL SHIZUOKA](https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw)のCC BY 4.0を選択し、画像は同梱しない。

`node scripts/verify-white-centerline.mjs` で区間と路面への接地を検証する。ローカル徒歩視点は `/bench/?preview-aerial-marks=5112`。

## 2.3km付近の中央線

静岡県 VIRTUAL SHIZUOKA の2021年オルソ画像で、モデル駅程2,300〜2,350m付近の白破線と、その先の幅の広い路面を照合した。2,350〜2,418m付近は中央線を判読できず、2,418m付近から橙色の実線が見える。白破線の位相を画像に近づけ、判読できない区間の中央線を省いた。樹冠や影で隠れる箇所があるため、切替位置・線幅・間隔は概算。2021年以降の現況は未確認。道路の線形・標高・衝突形状は維持した。

1,750〜2,300mの白破線は、描画中心と両側0.55mの明度差を県オルソで照合した。4mの線と6mの間隔を維持し、位相を3m補正し、2,297mで次の区間へ接続した。0.2m間隔の照合で塗装区間と隙間の明度差は−5.7から25.2になった。0.1mずらした標本では−7.2から25.4になった。樹影や画像の位置ずれを含む比較で、現地の線幅や間隔の実測値ではない。道路の高低差は維持する。

`python3 scripts/audit-shizuoka-white-dashes.py --cache /path/to/ortho-cache` で再照合できる。未取得の図郭が必要な場合だけ `--fetch` を付ける。

出典は[静岡県 VIRTUAL SHIZUOKA](https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw)のCC BY 4.0を選択。画像はワールドに同梱していない。

## 6.4km付近の路端舗装帯

静岡市の[PLATEAU 2023年度道路区域](plateau-road-areas.md)の `tran_0396c999` と、静岡県 [VIRTUAL SHIZUOKA](https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw)の2021年オルソ画像を照合した。画像では6,410〜6,460m付近の片側に灰色の舗装帯が見える。道路区域の外周から植生分の余裕を取り、6,405〜6,463mの範囲に地形に沿う舗装面を追加した。位置と幅は暫定中心線からの推定で、最大拡幅は約6.8m。

道路区域は舗装材や用途を示さない。舗装の材質、高さ、区間端は推定とし、駐車・待避の可否と柵の現況は未確認。既存の路端線、柵、本線の標高と横断勾配は維持する。画像は同梱しない。出典はワールド内の既存の表示に従う。

```sh
# Shapely 2 とプロジェクトの依存パッケージが必要
python3 scripts/derive-plateau-road-verge.py --check
node scripts/verify-road-verge.mjs
```

ローカルの俯瞰は `/bench/?preview-pullout=verge` で確認できる。

## 県立自然公園計画での路線確認

静岡県の[日本平・三保松原県立自然公園計画](https://www.pref.shizuoka.jp/_res/projects/default_project/_page_/001/017/650/nihondaira-kouenkeikaku.pdf#page=16)の表13では、日本平パークウェイを池田の県立自然公園境界から清水区清水馬走の日本平山頂に至る主要車道として整理している。清水側の旧清水日本平パークウェイと日本平線は別路線として掲載されている。

この区分を静岡側の対象路線の確認に用いる。計画上の公園境界と本ワールドの動物園駐車場入口は同一地点と確認できないため、起点や距離標は変更しない。表には道路中心線の座標や縦断高がなく、実寸線形の根拠には採用しない。資料の図版は収録しない。

## 官公庁の公開資料の追加照合

静岡県の[VIRTUAL SHIZUOKA](https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw)は、地表標高とオルソ画像を地形・道路表示・沿道植生の照合に使用済み。CC BY 4.0を選択し、加工内容と出典を各資料に記録している。環境省の[現存植生図2024](https://www.biodic.go.jp/category/sizen/34.html)も植生区分に使用済み。詳細は[標高](shizuoka-open-elevation.md)と[植生](vegetation-open-data.md)を参照。

国土交通省の[国土数値情報 道路](https://nlftp.mlit.go.jp/ksj/manual/QGIS_manual_05.htm)は2024年度版で更新された中心線と幅員区分を提供する。現行ルートとの照合結果と利用条件は[道路照合記録](mlit-road-reference.md)にまとめている。

静岡市の[地域景観資源の眺望地点改定資料](https://www.city.shizuoka.lg.jp/documents/8364/shiryou4.pdf#page=55)の日本平関連6地点を、暫定ルートと照合した。資料の修正案は計画案であり、整備済み施設の測量成果とは扱わない。座標から求めた平面距離は、夢テラス3階が約96m、展望回廊案が約42m、吟望台の碑案が約113m。芝生広場案は約284m、茶畑案は約406m、さくら通り駐車場北端案は約357mだった。距離は10m間隔にした暫定中心線への平面投影による概算で、道路からの歩行距離や眺望の可視性を示さない。

同資料の[夢テラスの記述](https://www.city.shizuoka.lg.jp/documents/8364/shiryou4.pdf#page=50)では、富士山は北東方向で、東側の樹林が眺望を遮る箇所もある。現行の富士山の方位と樹林を維持する。

眺望方向の確認には利用できるが、これらの座標から地形高や道路線形は確定できないため、ワールドの地形と縦断は維持する。資料の図版・写真は収録しない。

```sh
PYTHONDONTWRITEBYTECODE=1 python3 scripts/compare-city-viewpoints.py
```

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

## 静岡市の路線変更資料

[2025年2月の静岡市議会議案第47号](https://www.city.shizuoka.lg.jp/documents/55172/r72gatumaru2sasikae.pdf#page=96)に、池田日本平線の路線変更案がある。旧路線の起点は駿河区池田1773番3地先、終点は清水区馬走1522番30地先と記載されている。新案はA・B区間に分かれる。地番からモデル上の座標や距離を確定できないため、線形や山頂駐車場入口は変更していない。

[静岡市の道路台帳図案内](https://www.city.shizuoka.lg.jp/s2368/s001387.html)と[都市計画基本図の利用案内](https://www.city.shizuoka.lg.jp/s5698/s012532.html)も確認した。台帳図の転用制限と、基本図の用途による測量成果の承認要否があるため、図面の座標や形状は採用していない。

## 山頂付近の沿道駐車場

[OpenStreetMapのway 428695747](https://www.openstreetmap.org/way/428695747)は駐車場として登録されている。ODbL 1.0の外形を座標変換し、既存地形に沿って舗装を描画した。待避所としては扱わない。路面材質と高低差は推定。

静岡県の2021年オルソ画像で判読できた11区画の白線と、モデル距離6,589〜6,595.5mの入口を近似した。入口は本線へ舗装を接続し、その範囲の柵と路端線を開く。線は描画舗装面に沿わせた。線や入口の位置・寸法は画像と暫定中心線からの推定で、2021年以降の現況と利用可否は未確認。画像自体は同梱しない。

```sh
# Pillow、mapbox-vector-tile、pyproj、shapelyを使用
python3 scripts/audit-shizuoka-parking-markings.py --cache /path/to/ortho-cache --fetch
node scripts/verify-roadside-parking.mjs
```

画像照合は区画線12本の局所明度差の中央値63.7、後端線11点は76.0だった。入口の柵開口と本線への高さの接続をローカル検査する。取得は `--fetch` 指定時のみ行う。

```sh
python3 scripts/extract-roadside-parking.py
node scripts/verify-roadside-parking.mjs
```

## 静岡県オルソ画像の路面表示照合

静岡県 [VIRTUAL SHIZUOKA 中・西部点群データ](https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw)のオルソ画像をCC BY 4.0で参照した。対象の2021年撮影分は0.2m画素のTIFFと座標ファイルを含む。公開索引でルート周辺の24図郭を特定し、約181.7MBを一時領域に取得した。画像自体はリポジトリやワールドへ収録していない。

暫定中心線に沿う画像を横断方向へ展開し、白い矢羽と隣接舗装の明度差を照合した。画像で確認できた123個の位置をモデル距離へ近似し、舗装内に収まる白線として描画する。位置と横幅はモデル中心線に合わせて調整した。候補の原画像上の局所明度差は最小30.3、中央値69.7だった。樹冠による遮蔽や地図の位置差があり、全線の矢羽数と現地寸法を保証しない。2021年以降の変更は未確認。4.71〜4.75km付近に5個、5.24km付近に2個、5.33km付近に1個を追加した。4.70km付近の遮蔽された候補は採用していない。4.75〜4.80km付近の白い矢羽と、近年の実景記録にある赤い斜線も維持する。

2,269〜2,292mの進行方向左側に、路端から広がる灰色の面が見える。画像上の形を概算し、本線から連続する路端の張り出しを追加した。最大拡幅は約3.2m。面の材質、利用可否、正式な待避所の指定、柵の現況は未確認。拡幅部の標高は既存地形に沿わせ、仮想柵を外縁から約2m外側へ移した。道路の縦断標高は維持した。ほかの候補は樹冠や影で縁と用途を確定できていない。

ローカルでは `/bench/?preview-pullout=top` と `/bench/?preview-pullout=road` で確認できる。`node scripts/verify-roadside-pullout.mjs` で接合、高さ、柵の連続性と植生除外を検証する。

### 路端舗装と本線の接合

2,269〜2,292mの張り出しと6,405〜6,463mの舗装帯は、本線の横断勾配と縦断高から接合部の高さを求める。内端は本線より約2mm高くし、路肩側は0.8mかけて推定地表高へつなぐ。地形の高低差は維持する。舗装位置の根拠は[静岡県 VIRTUAL SHIZUOKA](https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw)と[静岡市の道路区域](plateau-road-areas.md)で、接合の高さと幅は設計上の推定値。現地の舗装段差は未測定。

`node scripts/verify-roadside-pavement.mjs` は本線と路端の描画メッシュを下向きに照合する。

矢羽の線幅を含めて路端白線の内側に収める。画像上で路端に近い矢羽は、暫定道路幅に合わせて外端を調整した。道路の縦断・横断は変更していない。

再照合には Python の Pillow、mapbox-vector-tile、pyproj、shapely を使う。取得は `--fetch` 指定時のみ実施する。必要な図郭は照合位置に応じて選ぶ。

```sh
python3 scripts/audit-shizuoka-ortho-markings.py --cache /path/to/ortho-cache --fetch
# 取得済みデータのみで再照合
python3 scripts/audit-shizuoka-ortho-markings.py --cache /path/to/ortho-cache
node scripts/verify-aerial-road-markings.mjs
```

ローカル画面は `/bench/?preview-aerial-marks=4434` または `/bench/?preview-aerial-marks=5241` で確認できる。

## オルソ画像を参考にした道路幅

同じ静岡県の2021年オルソ画像を中心線に沿って5m間隔で照合し、左右の白線らしい明部を抽出した。白線中心と横方向に0.6m離れた位置の明度差を周辺1.2mで比較した。候補の左右位置と評価値は [CSV](data/shizuoka-ortho-road-widths.csv) に記録した。明度差は白線であることや現地寸法を保証しない。

画像で幅の変化を確認しやすい6区間に推定値を適用した。追加した5,505〜5,520mでは4断面の左右白線候補を照合した。片側を判読しにくい断面は除外した。白線中心間隔にモデル上の線位置分0.36mを加える。断面間と代表幅への接続は滑らかに補間する。左右各0.5mの路肩は従来の仮定を維持する。樹冠、影、線の取り違え、中心線との位置差や撮影後の変更が誤差となる。実際の路肩幅は未確認。

左右の白線候補の中点を使い、従来の5区間で道路の水平位置も補正した。追加区間の中心線は維持する。明度差の評価値を重みに、前後8mを基準とする加重平均を求め、区間端の15mで補正量を滑らかにゼロへ戻す。5m間隔の補正量を三次補間し、従来の縦断標高と距離標は維持する。白線の中点は道路の実測中心や路面の頂部を示すものではない。61断面の画像上の候補に対する白線位置のRMSEは0.35mから0.21mになった。

```sh
node scripts/derive-observed-road-centers.mjs --check
node scripts/verify-observed-road-widths.mjs
```

```sh
# 取得済みデータで再照合。未取得の図郭が必要な場合のみ --fetch を付ける
python3 scripts/audit-shizuoka-ortho-widths.py --cache /path/to/ortho-cache
node scripts/verify-observed-road-widths.mjs
```

幅の広い区間は `/bench/?preview-aerial-marks=3625` と `/bench/?preview-aerial-marks=4805` で確認できる。

4,295〜4,370m付近では県オルソの外側白線を8断面追加照合した。白線間隔は約7.5〜7.9mで、両側を判読できない箇所は前後を補間した。4,275〜4,385mで代表幅へ滑らかに接続し、白線中点に合わせて中心の横位置も補正する。交差部の線の判読、線幅と路肩幅は推定で、現況と実測幅は未確認。

5,185〜5,215mでは、植生や柵の白い線を避け、舗装内側の外側白線を5断面で照合した。白線間隔は約6.4〜7.1m。5,170〜5,235mで代表幅へ接続する。片側を判読できない断面は補間した。全74断面の白線間隔RMSEは1.57→0.20m、白線位置RMSEは0.33→0.19m。

ローカル表示は `/bench/?preview-aerial-marks=5210`。

ローカル表示は `/bench/?preview-aerial-marks=4330`。

## 中央の二重線と斜線

2021年オルソ画像の約3,595〜3,678mには、中央線が二重に広がり、内側に白い斜線状の表示が見える。画像上の線候補を暫定中心線に投影し、横位置と二重線間隔を推定した。線の候補28点について周囲0.5mとの明度差の中央値は30.2だった。一部は影や摩耗で判別しにくく、斜線の向き・間隔・線幅は概算。現地の施工寸法や現在の表示は未確認。

二重線と斜線を路面の横断勾配に沿わせ、区間内の従来の単一中央線を置き換えた。道路中心線、縦断標高、舗装面と衝突形状は維持する。

```sh
python3 scripts/audit-shizuoka-ortho-median.py --cache /path/to/ortho-cache
node scripts/verify-aerial-road-median.mjs
```

画像の取得が必要な場合だけ監査コマンドに `--fetch` を付ける。ローカル表示は `/bench/?preview-aerial-marks=3635` で確認できる。

## 急カーブの赤い山形表示

約3,520m地点では県の2021年オルソ画像から、片側車線の赤い山形を近似した。対向側の橙色表示は画像上の位置を、既存のStreet Viewで「40」と読めた表示の位置推定に使用した。同一表示かは未確定。位置、寸法、色は推定で、現況は未確認。道路の高低差と衝突面は維持する。

静岡県の2021年オルソ画像の約3,382〜3,439mで、黄縁の赤い山形表示を両方向に計13個確認した。樹冠や影で判別しにくい箇所は追加していない。画像上の線と前後0.8mの明度差は最小26.7、中央値33.6。位置、幅、色は画像からの概算で、舗装端に収まるよう外端を調整した。路面の横断勾配に沿わせ、中心線と縦断標高は維持する。現地の寸法と2021年以降の状態は未確認。

```sh
python3 scripts/audit-shizuoka-ortho-curve.py --cache /path/to/ortho-cache
node scripts/verify-aerial-curve-markings.mjs
```

画像と索引の取得が必要な場合だけ `--fetch` を付ける。ローカル表示は `/bench/?preview-aerial-marks=3380` と `/bench/?preview-aerial-marks=curve` で確認できる。

約2,656〜2,769mの片側車線には黄色い山形表示が連続する。樹冠で判別しにくい箇所を除き、画像から推定した25個を追加した。既存の赤い表示13個と合わせた38個の局所明度差は中央値37.3。黄色い表示の端はモデルの中央線と舗装端に重ならないよう調整した。間隔・線幅・色は概算で、2021年以降の現況は未確認。俯瞰は `/bench/?preview-aerial-marks=yellow`、徒歩視点は `/bench/?preview-aerial-marks=2730` で確認できる。

約4,804〜4,866mの片側車線に赤い山形表示14個を追加した。画像の赤成分と周辺舗装との差の中央値は6.6。樹冠や影で判別しにくい箇所は除外した。表示の端は中央線と舗装端から離して配置する。色・幅・位置は推定で、現況は未確認。徒歩視点は `/bench/?preview-aerial-marks=4800` で確認できる。

## 白線照合の追加区間

県の2021年オルソ画像で4,175〜4,205m、5,820〜5,855m、6,480〜6,505mの両側白線候補を5m間隔で抽出した。候補は横断方向の明度差と前後0.4mの照合で選ぶ。幅は前後6mの加重平均、中心位置は両側候補の中点を前後8mで加重平均し、区間端で既存線形へつなぐ。縦断と距離標は維持する。6,385mからの既存区間と6,520mまでの追加区間は中心補正を連続させた。

生成に使わなかった中間18断面のうち、明度差40以上の17断面で幅のRMSEは0.75→0.32m、白線位置は0.55→0.27mだった。画像の候補に対する差で、実測誤差を示さない。影や柵の取り違え、撮影後の変化は残る。候補と中間断面は [追加候補](data/shizuoka-ortho-road-edge-extensions.csv) と [中間断面](data/shizuoka-ortho-road-edge-holdout.csv) に記録した。

```sh
python3 scripts/extract-shizuoka-road-edge-extensions.py --cache /path/to/ortho-cache --check
python3 scripts/extract-shizuoka-road-edge-extensions.py --cache /path/to/ortho-cache --holdout --check
node scripts/derive-observed-road-width-extensions.mjs --check
node scripts/derive-observed-road-centers.mjs --check
node scripts/verify-observed-road-widths.mjs
```
## 全線の白線候補と道路線形の追加照合

### 1.3km・2.27km・2.99km付近の白線

県の2021年オルソ画像で両側白線を確認し、1,306〜1,324m、2,272〜2,282m、2,980〜3,006mの線形と白線間隔を補正した。目視した概略位置の周囲で白線の明暗差を抽出し、偶数mの候補を平滑化した。区間端の前後10mで従来の形状へ接続する。

半mずらした照合断面の白線位置RMSEは順に0.567→0.091m、0.885→0.160m、0.876→0.218mだった。遮蔽や探索範囲の選択による偏りを含む画像候補との比較で、現地測量値ではない。道路縦断は変更後の描画中心線で県LP地表を再抽出した。

```sh
uv run --no-project --with pillow --with mapbox-vector-tile --with pyproj --with shapely python scripts/extract-shizuoka-local-road-edges.py --cache /path/to/ortho-cache --output docs/data/shizuoka-local-road-edges.csv --check
node scripts/derive-shizuoka-local-road-profiles.mjs --check
node scripts/verify-shizuoka-local-road-profiles.mjs
```

静岡県 VIRTUAL SHIZUOKA の2021年オルソ画像を5m間隔で照合した。隧道周辺と山頂交差部は除外した。左右の明部を探す際に道路交通センサスの代表幅と暫定中心線を参考にした。樹冠や柵の影響で候補がない断面もある。

生成用995断面から、周辺断面との整合があり、別の中間・監査断面でも白線位置の誤差が減る4区間を追加した。25〜85mは幅のみ、2,170〜2,225m・4,420〜4,495m・5,020〜5,070mは幅と中心位置を補正する。区間端は15mで既存形状へつなぐ。その他の区間、縦断高、距離標は維持する。

監査断面での白線位置RMSEは順に0.47→0.23m、0.99→0.15m、0.95→0.62m、0.54→0.42m。監査結果も区間選定に使用した。候補は画像と代表幅からの推定で、独立した現地測量精度は未確認。撮影後の変更も含まない。

### 1km付近の白線間隔

同じ2021年オルソ画像の1,005〜1,045mでは、中心位置の補正は監査断面で改善しなかったため幅だけを補正した。両端は15mで既存幅へ接続する。5断面ずつの照合で、幅のRMSEは中間断面0.36→0.34m、監査断面0.44→0.32m。白線位置はそれぞれ0.31→0.30m、0.36→0.29mだった。画像候補の誤差であり、現地の実測幅は未確認。中心線と縦断高は維持する。

`python3 scripts/derive-shizuoka-road-network-profiles.py --check` と `node scripts/verify-shizuoka-road-network-profiles.mjs` で再検証できる。

[生成用](data/shizuoka-road-network-train.csv)・[中間](data/shizuoka-road-network-holdout.csv)・[監査](data/shizuoka-road-network-audit.csv)のCSVを保存した。原画像は同梱しない。

```sh
# pillow、mapbox-vector-tile、pyproj、shapely が必要。未取得の公開図郭を取得する場合は --fetch を付ける。
python3 scripts/extract-shizuoka-road-network-edges.py --cache /path/to/ortho-cache --output docs/data/shizuoka-road-network-train.csv --check
python3 scripts/extract-shizuoka-road-network-edges.py --cache /path/to/ortho-cache --output docs/data/shizuoka-road-network-holdout.csv --holdout --check
python3 scripts/extract-shizuoka-road-network-edges.py --cache /path/to/ortho-cache --output docs/data/shizuoka-road-network-audit.csv --audit --check
python3 scripts/derive-shizuoka-road-network-profiles.py --check
node scripts/derive-observed-road-centers.mjs --check
node scripts/verify-shizuoka-road-network-profiles.mjs
```

## 日本平動物園入口の交通状況

静岡市の[都市再生整備計画](https://www.city.shizuoka.lg.jp/documents/7528/000081865.pdf#page=2)は、市道池田日本平線で休日に動物園の入庫待ちや山頂への交通が集中し、動物園入口交差点の右折待ちも課題と記載している。交差点を確認する際の参考にする。資料だけでは右折車線の実寸や信号の現況を確定できないため、道路形状と信号位置は変更しない。

静岡市の[日本平公園基本計画改定資料](https://www.city.shizuoka.lg.jp/documents/59691/20261125001.pdf#page=3)は将来の整備方針を示す。体験茶畑や新しい施設は計画として扱い、現況の設備として追加しない。

## 路面の位置別の色むら

静岡県 VIRTUAL SHIZUOKA の2021年オルソ画像をCC BY 4.0で加工した。描画中心線の左右1.0〜2.3mで各3点の平均RGBの中央値を取り、5m間隔の生成用断面と2.5mずらした照合用断面を[CSV](data/shizuoka-road-appearance.csv)に記録した。原画像は同梱しない。隧道と山頂交差部は対象外。

周囲75mの明度中央値を基準に、ばらつきの小さい近傍候補から補正を生成する。両側に共通する暗部と左右差は樹影の可能性を考慮して弱め、線形色空間での補正を最大±7.5%に制限した。左右と距離方向は連続補間する。色むらは画像明度に基づく推定で、舗装材・補修履歴の実測値ではない。樹影や撮影時の照明は完全には除去できず、2021年以降の現況は未確認。

生成に使わない中間断面の明度指標RMSは左689断面で0.1461→0.1325、右590断面で0.1446→0.1304。画像由来の指標との比較で、現地の反射率精度を示さない。道路形状と衝突面は変更せず、既存の頂点色を利用する。

```sh
uv run --no-project --with pillow --with mapbox-vector-tile --with pyproj --with shapely python scripts/extract-shizuoka-road-appearance.py --cache /path/to/ortho-cache --output docs/data/shizuoka-road-appearance.csv --check
python3 scripts/derive-shizuoka-road-appearance.py --check
python3 scripts/verify-shizuoka-road-appearance.py
node scripts/verify-road-appearance.mjs
```

未取得の図郭が必要な場合は抽出に `--fetch` を付ける。道路中心線を変更した際は画像との対応を再照合する。

## 舗装補修の表現

補修面を縦長と横長に分け、角の切り欠きと向きを変えた。外周にはUV換算で幅18〜30mmの封止目地と補修材の縁を設けた。各面は道路の三角形で切り出し、既存の舗装テクスチャを共有する。道路の縦断と衝突面は維持する。

補修位置・形状・目地幅は景観用の推定値で、県の0.2mオルソ画像では個々の目地を判読できない。現地の補修履歴と寸法は未確認。ローカルでは補修面の重なり、目地幅、道路面との位置差、共有材質を検証する。

```sh
node scripts/verify-road-repairs.mjs
node scripts/verify-road-cracks.mjs
node scripts/verify-road-repair-material.mjs
```

### 2.085〜2.115kmの白線と道路線形

県の2021年オルソ画像の両側白線候補を使い、幅と中心位置を補正した。2,070〜2,130mで従来線形へ接続する。遮蔽で候補が欠けるため、前後20mの整合候補を使って平滑化した。

中間5断面の白線位置RMSEは0.44→0.14m、監査5断面は0.35→0.12m。区間選定にも両方の結果を使った。現地測量精度や2021年以降の変更は未確認。

変更した描画中心線の69地点と半mずらした70地点で、県LP地表格子を再抽出した。従来位置の照合値と一致することを確認し、推定縦断を再生成した。地表格子と実際の舗装面の高さは一致を保証しない。

`python3 scripts/derive-shizuoka-road-network-profiles.py --check` と `node scripts/verify-shizuoka-road-network-profiles.mjs` で幅・中心位置を検査する。LP照合と再生成は既存の描画地表照合手順を使う。

### 5.1km付近の白線の横位置

静岡県 VIRTUAL SHIZUOKA の2021年オルソ画像をCC BY 4.0で加工し、5,112〜5,195mの白線の横位置を補正した。明るい線の位置を区間ごとに近似し、樹冠に隠れる範囲は前後を補間した。線幅0.14mと横位置は推定で、現地寸法や2021年以降の状態は未確認。道路の線形・縦断・衝突面は維持する。

0.25mと0.75mずらした標本で、線と左右0.4mの局所明度差はそれぞれ9.75から27.99、10.61から24.80になった。画像上の対比で、測量精度を示さない。区間選定にも同じ画像を使用した。

```sh
uv run --no-project --with pillow --with mapbox-vector-tile --with pyproj --with shapely python scripts/audit-shizuoka-5100-centerline.py --cache /path/to/ortho-cache
node scripts/verify-white-centerline.mjs
```

未取得の公開図郭が必要な場合だけ `--fetch` を付ける。画像は同梱しない。

### 路端白線の横位置

静岡県 VIRTUAL SHIZUOKA の2021年オルソをCC BY 4.0で加工し、2,290〜2,350m、2,380〜2,480m、3,100〜3,160m、3,680〜3,730m、4,850〜4,900m、5,120〜5,170m、5,550〜5,600mの片側の路端白線を補正した。画像の明部と周囲の差を5m間隔の生成用標本で比較し、他の3位相で照合した。区間端は従来位置へつなぐ。

3位相すべてで局所明度差が改善した。区間選定にも同じ画像を使用したため、現地測量による検証ではない。横位置は最大0.5mの推定補正で、道路の線形・縦断・横断勾配は維持した。撮影後の変更は未確認。加工した明度差の[CSV](data/shizuoka-edge-scores.csv)を保存し、画像は同梱しない。

```sh
python3 scripts/derive-shizuoka-edge-offsets.py --check
uv run --no-project --with pillow --with mapbox-vector-tile --with pyproj --with shapely python scripts/derive-shizuoka-edge-offsets.py --check --cache /path/to/ortho-cache
node scripts/verify-observed-road-edges.mjs
```

画像の未取得図郭が必要な場合だけ `--fetch` を付ける。

### 4.2〜4.4km付近の橙色中央線

静岡県 VIRTUAL SHIZUOKA の2021年オルソ画像をCC BY 4.0で加工し、4,200〜4,380mの橙色中央線を路面上で横方向に補正した。画像の明部から横位置を推定し、影のある箇所を前後で補間した。区間端では従来位置へ戻す。線幅0.14m、横位置、切替位置は推定値で、現地寸法と撮影後の変更は未確認。道路中心線・縦断・横断勾配は維持した。

生成候補の選定に使わなかった0.25m・0.75m位相の標本で、局所明度差は18.97→28.71、18.68→28.84となった。同じ画像による照合で、測量精度は示さない。

```sh
uv run --no-project --with pillow --with mapbox-vector-tile --with pyproj --with shapely python scripts/audit-shizuoka-orange-centerline.py --cache /path/to/ortho-cache
node scripts/verify-observed-orange-centerline.mjs
```

未取得の公開図郭が必要な場合だけ `--fetch` を付ける。画像は同梱しない。

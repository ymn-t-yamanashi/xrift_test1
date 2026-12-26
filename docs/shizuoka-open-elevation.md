# 静岡県オープンデータによる標高照合

## 道路脇の横断地形

舗装端の高さを起点に、静岡県LP地表の横断高差を路外へ反映する。舗装端から1.5mは補正せず、その外側2.5mで補正をなじませる。道路中心から32〜55mで徐々に従来地形へ接続する。近接する折返し、擁壁、隧道、山頂の専用地形では補正を抑える。急な崖を作らないよう補正量に上限を設ける。

生成用格子と位置をずらした[横断照合標本](data/shizuoka-cross-section-check.csv)では、中心から23〜34mの横断高差のRMSEが2.040mから1.502mになった。肩部との接続により7〜15mの区間では約4%悪化する。公開LPの補間値との比較で、路面や構造物の実測精度は未確認。`node scripts/verify-near-road-ground.mjs` で全区間の照合と舗装面の維持を確認する。

道路の水平補正を変更した際は、過去の地形を同じワールド座標で比較する。旧歩道橋付近では折返し補正があるため、旧線形を前提とする起伏の逆算に差が出る。固定座標の参照値は `scripts/fixtures/terrain-alignment-reference.json` に記録した。コミット `c0a530f` の地形と追加区間を含む2,799地点で照合する。参照値は `node scripts/derive-terrain-alignment-reference.mjs c0a530f` で再生成できる。

## 公開資料の再確認

静岡県の[VIRTUAL SHIZUOKA](https://virtualshizuokaproject.my.canva.site/)は点群、地表データ、オルソ画像などを公開している。利用する中・西部データの出典とCC BY 4.0の選択は下記に記す。国土地理院の[基盤地図情報](https://www.gsi.go.jp/kiban/index.html)にも1m・5m・10mの標高モデルがある。地域で整備方法と精度が異なり、詳細は[仕様](https://service.gsi.go.jp/kiban/app/help/)で確認できる。現行の地形には取得済みの静岡県標高を引き続き使用する。道路構造物の実測高さは未確認。

## 路肩と配置の照合

公開標高を使った地形の描画三角形と路肩・側溝の三角形を配置判定にも使用する。接続部は0.5m重ね、格子頂点の高さを路肩下に調整する。全線の41,849点で描画面と配置高さを照合し、対象点に接続の隙間はなかった。重なり部分では地形が路肩より最大約0.12m高い箇所が残る。これは描画面の照合結果で、現地の測量精度を示さない。

## 出典と利用条件

- 静岡県 [VIRTUAL SHIZUOKA](https://www.pref.shizuoka.jp/machizukuri/1049255/index.html)。[静岡県中・西部点群データの説明](https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw)では、グラウンドデータから内挿した0.5m格子の標高データを公開し、CC BY 4.0とODbLのデュアルライセンスとしている。
- 今回はCC BY 4.0を選択した。産業技術総合研究所の[シームレス標高タイル仕様](https://tiles.gsj.jp/tiles/elev2/index.html)にある `shizuoka` を取得した。産総研の[利用条件](https://www.gsj.jp/license/license.html)に従い、出典と加工内容を表示する。
- 出典表示は「静岡県 VIRTUAL SHIZUOKA、産総研 シームレス標高タイル（CC BY 4.0）」とし、上記の出典と[ライセンス](https://creativecommons.org/licenses/by/4.0/deed.ja)へリンクする。タイルは2025年4月の標高改定対応済みと産総研が記載している。

## 照合結果

2026-12-20、暫定道路中心線を10m間隔と終点の計700地点で照合した。[抽出結果](data/shizuoka-ground-profile.csv)はタイルからの双線形補間値で、道路管理者による路面測量値ではない。元データの標高分解能は0.1mで、CSVの小数第2位は補間結果の表示桁に当たる。標高の精度を保証する桁数ではない。

| モデル距離 | 公開地表標高 | 起点からの地表高低差 | 現行の推定道路高（相対） |
| --- | ---: | ---: | ---: |
| 0m | 73.09m | 0m | 0m |
| 1,000m | 141.71m | 68.62m | 68.62m |
| 1,500m | 176.49m | 103.40m | 103.42m |
| 3,000m | 184.25m | 111.16m | 111.30m |
| 5,000m | 195.98m | 122.89m | 122.92m |
| 6,985.531m | 280.77m | 207.68m | 207.70m |

初回の旧縦断との照合では、隧道を除く692地点の差は平均絶対値33.60mだった。地表には道路構造物や橋の高さが正しく現れない場合があり、中心線もOSM由来の暫定線形である。差は路面高の誤差と断定できない。

現行ワールドの道路高・地形は変更していない。地表高をそのまま路面に採用すると橋・トンネル・折返し付近の接続が変わるため、道路構造と横断方向の照合を進める際の参考にする。

## 再取得

Pillowを利用できるPython環境で次を実行する。タイルは一時ディレクトリにキャッシュし、ワールド実行時には外部サービスへ接続しない。

```sh
python3 scripts/survey-shizuoka-elevations.py --output /tmp/shizuoka-ground-profile.csv
```

道路中心線を変更した場合は再取得する。処理は緯度経度への逆変換、標高タイルの符号付き24ビット値の復号、双線形補間を行う。CSVは静岡県の標高を経路距離に沿って抽出・補間した加工データで、経路の水平線形はOpenStreetMapの道路データに由来する。

## 道路周辺地形への反映

静岡県の [VIRTUAL SHIZUOKA](https://www.pref.shizuoka.jp/machizukuri/1049255/1052183.html) は、公開データをCC BY 4.0で提供している。産総研の[標高タイル仕様](https://tiles.gsj.jp/tiles/elev2/index.html#静岡県)にも静岡県の出典と条件が記載されている。産総研の[利用条件](https://www.gsj.jp/license/license.html)と[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)に従い、出典と加工内容を表示する。

道路の縦断と路肩を維持するため、公開地表をそのまま路面高に置換していない。10m格子へ抽出・0.1m単位に丸めた地表から、道路沿いの地表基準を滑らかに補間した値を差し引き、横断方向の起伏を既存地形に加えた。基本補正は道路表面端から12mまでは加算せず、55mで全量を反映する。既存の山側斜面は維持する。地表には橋・トンネルの路面が表れない場合があり、生成地形の絶対標高と道路縦断は現地測量値を保証しない。

2026-12-20、道路端から3〜55mの範囲に横断補正を追加した。3m以内の路肩と側溝、既存の斜面・擁壁・隧道付近を保護する。補正は道路端からの距離に応じて上限を設け、30〜55mで減衰させる。公開地表の位置ずれや切土との差を含む推定処理で、実測した道路断面ではない。

斜面の奥は公開地表へ接続した。3,160〜3,250m、4,180〜4,250m、6,040〜6,380mの既存斜面を対象に、道路端から7〜28mで徐々に公開地表由来の横断起伏を反映し、40〜75mで従来地形へ戻す。壁と路肩の付近、反対側、区間端、道路縦断は維持する。公開地表と実際の擁壁背面の一致は未測量で、補間範囲は推定。

`node scripts/verify-hillside-ground.mjs` で各斜面の横断勾配を比較する。公開地表との差の二乗平均平方根は順に0.586から0.441、0.199から0.178、0.691から0.575へ減少した。

急斜面の建物外周で基礎の補間線が地表より上に出る箇所があり、基礎の地中への深さを1.5mから4.5mへ変更した。建物の屋根高さは維持し、外周の接地を再検証した。

全線の7,428横断区間で公開地表の勾配との差を比較し、二乗平均平方根差は0.371から0.259に減少した。道路面と縦断は維持する。

路肩との接続では、地形を切り抜く境界の高さを座標から再取得する。3,365m・3,580m・5,910mの18点で描画地形の衝突高さを確認し、配置用地表との差は最大0.229mだった。ローカルの固定視点で路肩の隙間も確認した。実景の横断測量とXR実機表示は未確認。

格子は279×229点で、座標は現行ワールドの東向きX・南向きZを使用する。元タイルの双線形補間結果を格子化した値と、別途抽出した700地点の照合差は平均0.302m、95%点0.954mだった。これは格子化による差で、測量精度を示さない。道路縦断の起終点差は公開LP格子の207.70mを使用する。従来地形との差は公開地表に由来する補正を除いて99地点で検証する。

```sh
python3 scripts/extract-shizuoka-terrain.py --output nihondaira-world/src/shizuokaTerrainData.ts
node scripts/verify-shizuoka-terrain.mjs
```

抽出時だけ不足タイルを取得し、一時キャッシュを再利用する。ワールド実行時に標高サービスへ接続しない。中心線や座標変換を変更した場合は格子を再生成して照合する。

植生の根元は、道路から離れた位置で実際の5m地形三角形へ補間して接地させる。800地点の検査で、連続関数と描画三角形の高さの差は最大1.639mだった。道路脇は側溝を含む専用メッシュを使うため従来の接地方法を維持する。

## 道路縦断の推定更新

### 描画中心線に合わせた縦断

県のLP地表を、平滑化と白線照合を反映した描画中心線で再抽出した。偶数mの標本から5m間隔の縦断節点を生成し、欠損は前後の有効点で補間する。隧道付近は従来どおり前後の地表を結ぶ。通常区間の平滑化幅は6m、山頂入口では徐々に5.8mへ狭める。起終点の高低差207.70mを維持する。

生成位置から0.5mずらした6,825点の照合では、従来の縦断と公開地表のRMSEは0.0407m、更新後は0.0297m。最大差は0.2376mから0.2424mとなった。同じ県LP格子からの照合で、現地の舗装面の測量精度は未確認。

出典は[静岡県 VIRTUAL SHIZUOKA](https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw)の[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)。原図郭は同梱せず、[生成用](data/shizuoka-render-profile.csv)と[監査用](data/shizuoka-render-profile-audit.csv)の加工値を保存する。

```sh
uv run --no-project --with numpy --with pyproj python scripts/extract-shizuoka-render-profile.py --cache /path/to/grid-cache --output /path/to/profile.csv
uv run --no-project --with numpy --with pyproj python scripts/extract-shizuoka-render-profile.py --cache /path/to/grid-cache --phase 0.5 --output /path/to/audit.csv
python3 scripts/fit-shizuoka-road-profile.py --update
node scripts/verify-shizuoka-render-profile.mjs
```

### 道路始終点の地形接続

道路の切り抜きを最近傍距離の円形端で止めていたため、始点の後方に地形と衝突面の欠けがあった。切り抜きを道路端面で止め、始終点の外側に地形を戻した。道路の線形と縦断は維持する。

始点後方8〜25mでは、県の2021年LP地表格子を基準に地形を補正した。補正は端面から8mまで、後方25〜45m、横方向12〜30mで滑らかに移行する。描画面450点の地表との差はRMSE約3.52mから0.184mになった。公開格子とモデル起点を合わせた比較で、現地測量の精度は未確認。

`node scripts/verify-terrain-route-ends.mjs` で始終点の描画面の被覆、舗装との上下関係、始点後方の公開地表との差を検査する。ローカル表示は `/bench/?preview-terrain-end=start` と `end` で確認できる。出典は[静岡県 VIRTUAL SHIZUOKA](https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw)のCC BY 4.0。

舗装と路肩の接合では、舗装端の直下5mmに路肩の断面点を設ける。以前の斜面補間では、1m間隔の全線照合で路肩が舗装端より最大約11cm高い箇所があった。道路の縦断と横断勾配は維持し、接合点から外側の地形へつなぐ。側溝と山側斜面も同じ接合点を使う。位置と高さはモデル上の接合値で、現地の測量値ではない。

```sh
node scripts/verify-road-shoulder-join.mjs
```

山頂の特殊舗装部を除き、10m間隔で舗装面と路肩の三角形の上下関係を検査する。山頂舗装は専用検証で確認する。

路肩の断面は内端・舗装端・地形端の各座標を照合し、各軸1mm以内、最大間隔1mで間引く。側溝と山側斜面の区間は元の断面を保持する。全線左右の断面は140,404から41,816へ減り、舗装と路肩の上下関係は1,388点で確認した。

当初は静岡県公開地表の700地点を15m標準偏差で平滑化した。現在は[LP格子の密な照合結果](data/shizuoka-lp-dense-profile.csv)を使い、2m間隔の標本を原則10m標準偏差で平滑化して5m間隔の縦断節点を作る。山頂入口の約125mでは標準偏差を6mまで徐々に狭める。5,650〜5,780mの隧道周辺は両端を補間する。起終点差はLP格子の207.70mを使用する。旧モデルの217.49843mに合わせて加えていた9.79843mの線形補正を除いた。周辺地形と共有する10mタイルの起点基準は維持し、終点差0.02mを共有基準の換算に使用する。路面の実測縦断は未取得で、公開地表に基づく推定値になる。

生成に使わない奇数メートルのLP格子で、隧道を除く地表との二乗平均平方根差は0.0501m。1mごとの推定勾配は−8.98〜9.49%、下りの合計は67.58m。同じ公開格子内の照合で、実際の路面高の精度を示さない。橋や構造物の高さは地表データだけでは確認できない。

```sh
python3 scripts/fit-shizuoka-road-profile.py
# 公開地表の抽出値を更新した場合に縦断と道路座標を再生成する
python3 scripts/fit-shizuoka-road-profile.py --update
# 取得済み図郭から密な標本を再抽出する場合
uv run --no-project --with pyproj --with shapely --with mapbox-vector-tile python scripts/audit-shizuoka-grid-profile.py --step 1 --cache /path/to/cache --output /tmp/lp-dense.csv
node scripts/verify-estimated-elevation.mjs
```

### 山頂入口の縦断補正

描画中心線の6,860〜6,985.531mを県の2021年LP地表格子と照合した。標準偏差を10mから6mへ徐々に狭め、山頂入口の下り始めの形状を残した。生成に使わない半メートル位置126点で、地表との差のRMSEは0.1254mから0.0740m、最大差は0.401mから0.238mになった。起終点の高低差207.70mは維持する。

照合値は0.5m地表格子の双線形補間で、路面の実測値ではない。地表と舗装面の差や撮影後の変更は含まない。出典は[静岡県 VIRTUAL SHIZUOKA](https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw)の[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)。

```sh
python3 scripts/extract-shizuoka-summit-profile.py --cache /path/to/grid-cache --check
node scripts/verify-shizuoka-summit-profile.mjs
```

[静岡県のMMS点群](https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw)も調査した。2026-12-24に、[AWS公開カタログ](https://registry.opendata.aws/virtual_shizuoka/)の公開S3索引を暫定中心線と照合した。既存のローカル座標換算式で経緯度化した中心線をEPSG:6676へ投影し、国土基本図の地図情報レベル500（300m×400m）で1m間隔に標本化した。中心線から半径20mまでを5m間隔で確認し、中心線は22図郭、候補範囲は24図郭だった。公開ファイル名の照合では、2021年の系VIII・ND図郭614件に候補24図郭との一致はなく、2019・2020・2022・2025年も同じルート図郭の掲載はなかった。確認はS3のオブジェクト一覧だけで行い、LAS点群は取得していない。

これは現行の暫定中心線と公開S3索引で確認できる範囲の結果で、MMS点群が他の索引・場所・位置ずれで存在しないことを証明しない。道路面の実測値として利用できるデータは確認できていないため、道路縦断は従来どおり地表格子に基づく推定値として扱う。図郭の定義は[GSJの国土基本図図郭コード解説](https://gsj-seamless.jp/labs/tools/zukakuCodeNote.html)と[国土地理院の公共測量標準図式・付録7](https://psgsv2.gsi.go.jp/koukyou/jyunsoku/pdf/R5/R5_junsoku_furoku7.pdf)に基づく。再照合は次のコマンドで行う。

```sh
uv run --no-project --with pyproj python scripts/audit-shizuoka-mms-coverage.py --fetch
```

### LPグリッド原典との全線照合

[静岡県 VIRTUAL SHIZUOKA 中・西部点群](https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw)のLPグリッドをCC BY 4.0で利用した。公開図郭索引から2021年の22図郭を選び、暫定中心線の10m間隔699地点に最も近い0.5m格子を抽出した。原典と中心線の水平距離は最大0.341mだった。加工結果は[照合CSV](data/shizuoka-lp-grid-profile.csv)に記録する。格子値は地表を表し、道路管理者による路面測量値ではない。

従来の2025年標高タイル由来の値との差は中央値+0.22m、範囲+0.11〜+0.42mだった。差の原因は確定していない。隧道区間を除く200mごとの高さ変化と現行モデルの差は最大0.687mだった。現行モデルは旧来の全線高低差を保つ線形補正を含む。全線の絶対標高や橋・隧道の路面高をこの照合で保証するものではない。縦断と地形は維持した。

再抽出には Python の `mapbox-vector-tile`、`pyproj`、`shapely` を使用する。公開ファイルの取得は `--fetch` 指定時のみ行う。

```sh
python3 scripts/audit-shizuoka-grid-profile.py --fetch --cache /path/to/cache
node scripts/verify-shizuoka-grid-profile.mjs
```

ミニマップの「道路高（起点比）」は最寄りのモデル道路中心高と全線起点との差を表示する。飛行中のプレイヤー高度は含まない。

「道路標高（推定）」は静岡県公開地表の起点標高73.09mに、モデル道路の起点からの高低差を加えた値を表示する。道路管理者の路面測量値ではなく、橋や隧道の高さにも推定を含む。道路の縦断は維持する。

## 北側遠景の公開地表

北側の仮の稜線を、同じ静岡県標高タイルから抽出した20m格子の地表へ置き換えた。19,552点を0.1m単位で保存する。既存地形との境界は元の5m地形格子と同じ位置・高さで接続し、手前160mで公開地表の相対高さへ移行する。道路の縦断・既存の道路脇地形は維持する。外縁は描画の端を下げるための処理を含む。

絶対標高から道路起点の公開地表73.09mを引いてワールド高さへ変換する。道路高との接続補正と外縁処理を含むため、全域が実測地表と一致するわけではない。地形は衝突形状にも使用する。建物や植生の位置をこの格子から推定する処理はない。

```sh
python3 scripts/extract-shizuoka-horizon.py --output nihondaira-world/src/shizuokaHorizonData.ts
node scripts/verify-shizuoka-horizon.mjs
node scripts/measure-local-render.mjs --diagnose
```

元タイルとの4点照合、既存地形との549境界点の照合、ローカル描画時の遠景衝突判定を検証する。俯瞰表示はローカルの `/bench/?preview-horizon=1` で確認できる。

固定視点2,288m・3,400m・4,560mの短時間診断では、追加前後の描画呼び出しは213→213、521→530、470→476回、三角形数の増加は0・22,998・20,168だった。遠景は960m区画にまとめた。SwiftShaderの3フレーム計測で、XR実機性能は未確認。

## 道路脇の2m格子

同じ静岡県公開標高から道路周囲80m以内を2m格子に抽出した。32m四方の1,281タイルを0.1m単位で保存する。道路端から32mまでは細かい格子を使用し、32〜55mで従来の10m格子へ移行する。欠損時は10m格子を使用する。路面、路肩の保護範囲、道路縦断は維持する。

格子点と異なる1,392地点で元タイルと照合した結果、平均絶対差は10m格子の0.485mから0.070mに、95%点は1.443mから0.213mになった。地形の補正と道路への接続を含まない格子自体の照合値で、現地の測量精度を示さない。描画地形は5m格子を基本とし、道路脇の補正上限と既存の斜面保護を維持する。

```sh
python3 scripts/extract-shizuoka-roadside-grid.py \
  --output nihondaira-world/src/shizuokaRoadsideGrid.ts \
  --samples-output docs/data/shizuoka-roadside-samples.csv
node scripts/verify-shizuoka-roadside-grid.mjs
node scripts/verify-shizuoka-roadside.mjs
```

抽出にはPillowを使用する。不足タイルのみ取得し、実行時に標高サービスへ接続しない。出典と利用条件は本書冒頭の静岡県・産総研の記載に従う。

## 道路周辺の描画地形の細分化

道路中心線から60m以内に中心がある5m格子を4分割し、約2.5m間隔の三角形で地表を描画・衝突判定する。隣の粗い格子には辺の中点を設けて接続する。道路から離れた植生の接地と樹木の接地影も同じ三角形を参照する。路肩付近の植生は専用断面と連続地表を使う。路面、縦断、側溝の断面は維持する。

全244,408格子の辺の一致と面の向きを検査した。道路周辺2,208地点では、連続地表関数から描画三角形への補間誤差の二乗平均平方根が0.219mから0.113mになった。地表関数は推定を含み、この差は現地測量との差を示さない。

ローカルの3視点診断では、地表の衝突確認点の最大差は0.214mから0.039m、道路脇18点の最大差は0.230mから0.093mになった。2,288m・3,400m・4,560mの描画三角形数は約112万→116万、254万→264万、248万→260万で、描画呼び出し数は同じだった。各3フレームのソフトウェア描画による参考値で、XR実機性能は未確認。

```sh
node scripts/verify-terrain-refinement.mjs
node scripts/measure-local-render.mjs --diagnose
```

## 道路曲線部の横断勾配

静岡県の公開地表から道路中心の左右2mの高さを取得し、中心線の曲率と照合した。曲線の外側が高い傾向を踏まえ、左右差と曲率を平滑化して片勾配を推定する。両勾配から片勾配へ連続的に移行し、片勾配は最大8%に制限する。隧道5,650〜5,780mと両端では従来の2%両勾配へ戻す。道路中心の縦断高と全体の高低差は維持する。

これは地表と暫定中心線を使った推定で、路面の測量値ではない。道路位置のずれや橋の下の地表が含まれる可能性がある。描画・衝突・路肩・塗装・進入部・落ち葉に同じ横断面を使う。生成に使わなかった5mずらした断面で公開地表の左右差との二乗平均平方根差を比較した。

6,640m付近の急な進入交差部では、道路面同士の重なりを検出した。検査した三角形中心では最上面との差は2cm未満だった。交差部全体の面分割と現地の路面高は未確認。

```sh
node scripts/derive-road-crossfall.mjs --check
node scripts/verify-road-crossfall.mjs
```

元データを更新した場合は `node scripts/derive-road-crossfall.mjs` で再生成する。

## 山頂進入交差部の舗装面

6,630〜6,660mの急な折返しでは、従来の道路帯が平面上で重なる。道路帯の水平投影を統合し、舗装と中央線を重複しない三角形へ再分割した。中央部の高さは縦断上の3地点を通る平面で推定し、両端で従来の横断面へ接続する。中心線との差は検査点で最大約2.1cm。実際の交差部の測量値は未取得。

舗装の内側に折り込まれた路端白線を除き、横断歩道の出入口には歩行者柵の開口を設けた。柵は統合した舗装外周から約0.35m外側へ沿わせ、横断歩道との余裕を検査する。支柱と横材には衝突形状を付ける。柵の開口位置と寸法は推定。

```sh
# 再生成には Shapely 2.1 以上が必要
python3 scripts/derive-summit-road-surface.py
python3 scripts/derive-summit-road-surface.py --check
node scripts/verify-summit-road-surface.mjs
```

描画三角形の平面重複面積、接合断面、横断歩道の開口、Rapierの衝突面をローカル検査する。

## 描画縦断の補間

従来の描画点は水平線形と同じ三次補間を高さにも使い、推定縦断との差が最大約16mmあった。本線の描画点には推定縦断の高さを直接使用する。中心線と推定縦断を参照する。独自の道路点を渡した場合は、その点の高さを補間する。

`node scripts/verify-estimated-elevation.mjs` で全描画点と推定縦断の差を0.00000051m以内に検査する。この精度は計算上の一致であり、現地路面の測量精度を示さない。

## 日本平隧道の土被り

隧道付近の側方地形と覆工上部を公開標高へ接続した。坑口の土被り・内空・照明の推定条件と検証方法は[日本平隧道の表現](nihondaira-tunnel.md)に記載する。道路の縦断は維持した。

## 山頂周辺の地表

6,450m以降の山頂道路周囲では、静岡県の2m格子を優先し、欠損時は10m格子を使用する。山頂域の高さは既存の縦断に用いた起点補正と終点補正でワールド座標へ変換する。道路端から8mまでは従来の地表を維持し、その外側27mで接続する。6,040〜6,380mの擁壁・斜面付近を保護し、山頂区間への平面距離に応じて接続する。道路中心の縦断と舗装面は維持する。

6,450〜6,980mの道路両側、中心から30〜110mのうち接続対象となった900点では、変換した公開標高との差の平均絶対値が連続地表で2.562mから1.236m、配置面で2.560mから1.238mになった。公開標高との差であり、現地測量との精度は未確認。路肩や既存の斜面では公開標高との差が残る。

```sh
node scripts/verify-summit-terrain.mjs
```

## 山頂の折返し間の地形

山頂付近では、水平距離が近い二つの道路の高さが約17m異なる。最近傍の道路が切り替わる境界で地表が急変していたため、周囲の道路高さの分散に応じて路肩外側の補間を早めた。道路端から地形切り抜き幅までの高さと道路縦断は維持する。

高低差のある道路が近接する場所では、道路からの距離と周辺道路の高さに応じて静岡県の公開地表へ接続する。標高換算の補正は周辺道路の距離で加重する。路肩との重なりは外端でも地形三角形を分割し、急斜面が路肩へ突き出るのを抑えた。山頂付近の描画面を2m間隔で検査した結果、最大勾配は6.14から3.44になった。変更前の勾配が3を超える47点の二乗平均平方根は4.30から1.55になった。急な斜面は残り、現地の法面形状は未測量。

`node scripts/verify-folded-terrain.mjs` で道路直近3,491点の高さ保持と描画面の勾配を検証する。

## 遠方地形と公開標高の接続

道路から80m以内は従来の地形を維持する。80〜200mで静岡県の公開10m格子へ滑らかに接続し、200m以遠では格子の補間標高を使う。格子の外縁では補正を滑らかに減らす。ワールドの相対高さへ変換するため、起点標高と既存の終点補正を使う。補正は起終点を結ぶ平面方向に連続させる。現地測量による絶対標高の保証はない。

接続を120〜240mとしていた時の18,000点の比較では、遠方9,662点の補正後公開地表との差の二乗平均平方根は12.68mから計算上0mになった。接続距離の更新後は、旧接続と描画三角形を照合した。道路から100・120・160・200mで公開地表との差のRMSは順に3.69→3.41m、4.01→2.97m、3.52→1.26m、1.47→0.31m。5m間隔での旧接続からの勾配変化は最大0.243だった。公開格子との比較で、現地の測量精度は保証しない。

`node scripts/verify-distant-terrain.mjs` で再検証できる。

Chromeの固定視点2,288m・3,400m・4,560mの短時間診断では、描画三角形は1,006,736→1,010,661、2,169,780→2,183,424、1,942,507→1,956,171。描画呼び出しは230・554・519回で変化なし。ソフトウェア描画の各3フレームによる参考値で、XRift実機性能は未確認。
# 静岡県LP横断断面による道路脇の補正

静岡県の[中・西部点群](https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw)の2021年LPグラウンドグリッドをCC BY 4.0で利用した。県の[成果報告書](https://www.pref.shizuoka.jp/_res/projects/default_project/_page_/001/029/078/kannseihuroku1.pdf#page=4)に示される0.5m格子は地表点群からの内挿値。原典の各格子に近い点を暫定中心線に沿って抽出した。道路管理者による路面や擁壁の測量値ではない。

5m間隔の1,398断面で、左右それぞれ中心線から8mの地表を基準に横断高差を求めた。3mの路肩保護帯から徐々に補正し、中心線から22〜40mで従来地形へ戻す。擁壁・隧道・山頂と近接する別の道路の周辺は補正を抑える。道路縦断と起終点の推定高低差207.70mは維持する。元の32,144点のうち31点は対応する格子がなく、短い欠損のみ隣接断面から補間した。

生成に使わなかった駅程と横位置の1,397断面で、専用地形などを除く7,848区間を比較した。中心線から7〜10m、10〜15m、15〜23m、23〜34mの横断高差の二乗平均平方根差は順に1.55→0.90m、1.31→0.58m、1.33→0.74m、2.08→1.61m。公開地表との差であり、現地の道路横断精度は未確認。

```sh
python3 scripts/extract-shizuoka-cross-sections.py --cache /path/to/cache --output /tmp/cross.csv --fetch
python3 scripts/build-shizuoka-cross-sections.py --input /tmp/cross.csv
node scripts/verify-shizuoka-cross-sections.mjs
```

抽出には `numpy`、`pyproj`、`shapely`、`mapbox-vector-tile` が必要。`--fetch` を省くと既存キャッシュのみを使用する。ワールド実行時の取得はない。出典表示と利用条件は本書の「出典と利用条件」に従う。

旧版では地形補正後に案内板の支柱を地中まで延ばし、架空線が斜面に接近する区間で両端の電柱を延長していた。32分割の検査点で地表との余裕を5.5m以上にした。電柱高8.20〜9.86mは当時の推定値で、電柱と架空線は2026-12-26にワールドから削除済み。

## 描画位置に合わせた道路脇の横断補正

元中心線と平滑化した描画中心線には横ずれがある。元中心線から抽出した横断高差を描画中心線へそのまま移すと、急斜面で異なる地表位置の高さを使う。現在は描画位置と左右8mの基準点で静岡県由来の2m格子を読み、その高差を使用する。格子が欠損した場合は従来のLP横断高差を使用する。道路・路肩、隧道、山頂と近接道路の保護範囲、縦断は維持する。

従来方式と同じ7,890区間のLP照合では、中心線から7〜10m、10〜15m、15〜23m、23〜34mの高差RMSEがそれぞれ0.90→0.73m、0.58→0.26m、0.73→0.23m、1.60→1.37mになった。2m格子と照合用LP点は同じ公開地表に由来するため、独立した現地測量の精度を示さない。

`node scripts/verify-shizuoka-cross-sections.mjs` で従来方式との比較を再実行できる。

## 石積み斜面の先の横断補正

6,380〜6,620mでは、石積み斜面を抜けた後の道路脇にも公開地表の横断起伏を反映する。斜面端から45mで補正を立ち上げ、6,500〜6,620mで収束させる。道路・路肩、既存の石積み斜面、山頂の折返しは維持する。

生成に使わなかったLP断面の352区間で横断高差を比較し、二乗平均平方根差は1.440mから1.094mになった。公開地表との比較で、道路や法面の実測精度を示す値ではない。

`node scripts/verify-cross-section-extension.mjs` で変更前との比較と保護区間を検査する。ローカル画面は `/bench/?preview-hillside=6450` で確認できる。

## 公開LP格子の直接利用

[静岡県 VIRTUAL SHIZUOKA](https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw) の2021年LP地表格子（CC BY 4.0）を道路周囲の2m格子へ直接補間した。図郭の取得先は `docs/data/shizuoka-canopy-height-sources.json` の `grid` に記録した。範囲外と欠損では従来の産総研シームレス標高を維持する。道路面や専用地形の保護処理は維持する。

元LP格子から選んだ非格子点1,992点でRMSEは0.122m、絶対誤差の95%点は0.234mだった。照合点は同じ公開データ由来で、現地測量による精度保証はない。

取得済みの図郭ZIPを指定して再生成できる。Pythonには NumPy と pyproj が必要になる。

```bash
python3 scripts/refine-shizuoka-roadside-grid.py --cache /path/to/grid --base nihondaira-world/src/shizuokaRoadsideGrid.ts --output /path/to/grid.ts --samples-output /path/to/check.csv
node scripts/verify-shizuoka-roadside-lp.mjs
```

## 南・東・西側の公開地形

北側の20m格子を南へ延長し、全51,512点を収録した。既存の北側19,552点は変わらない。道路周辺の5m格子の外側から東西と南を接続し、北側遠景との境界も同じ高さを使用する。公開標高への移行には境界から最大160mの補正を加える。道路縦断と既存の道路周辺地形は維持する。

南端付近の1,452点は公開タイルの欠損値。当初は欠損をまたぐ面を生成せず、海面表示の範囲を広げた。現在は下記の行政区域データで海岸を切り抜く。地形の外縁は描画端を下げる処理を含む。

海面は遠方ほど空の地平線色へ移行させる。海面高と色は景観用の推定で、潮位や波の観測値は使用していない。南側の俯瞰をローカル画面で確認した。

### 南側海岸線の接続

国土交通省 [国土数値情報 行政区域データ・静岡県2025年版](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N03-2025.html)を[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)で使用した。行政区域の陸側を結合し、南方向のワールド座標Z=2,390m以降の既存20m標高格子を海岸線で切り抜いた。海岸線の頂点を推定海面高へ接続し、内陸は公開格子の高さを補間する。6,118頂点・11,151面を生成した。

行政区域の境界は2025年時点の資料で、現地の潮位・海底地形・護岸形状は再現していない。座標変換と海岸付近の高さは近似で、現地測量精度を示さない。ローカルで海岸の表示と面の接続を確認した。

```sh
uv run --no-project --with shapely==2.1.2 python scripts/derive-shizuoka-coast.py --input /path/to/N03-20250101_22_GML.zip --check
node scripts/verify-shizuoka-surroundings.mjs
```

ローカル表示は `/bench/?preview-coast=1`。通常の実行時にデータを外部取得しない。

国土数値情報の森林区分を使い、描画三角形上に遠景の林冠を追加した。2,744本の配置は区分と面積に基づく推定で、樹種や個体位置の測量値ではない。

```sh
uv run --no-project --with pillow python scripts/extract-shizuoka-horizon.py --output nihondaira-world/src/shizuokaHorizonData.ts
node scripts/verify-shizuoka-horizon.mjs
node scripts/verify-shizuoka-surroundings.mjs
```

ローカル画面は `/bench/?preview-surroundings=south`、`east`、`west` で確認できる。
## 道路横断勾配のLP地表照合

静岡県 VIRTUAL SHIZUOKA の[中・西部LP地表格子](https://www.geospatial.jp/ckan/dataset/virtual-shizuoka-mw)をCC BY 4.0で利用した。描画道路の中心と横断方向から、左右2.5mまでの地表高を0.5m格子で双線形補間した。原格子の高さは0.1m単位で、CSVの小数第3位は補間結果の表示桁に当たる。

10m間隔の±1m・±2mから両勾配と片勾配を推定し、前後30mの範囲で重み付き平均した。地表の段差の影響を抑え、両勾配0〜4%、片勾配±8%に制限した。欠損部、隧道、山頂交差部付近は従来の推定へ滑らかに戻す。道路中心の縦断高は維持する。

生成に使わない2.5mずらした駅程の±1.5m・±2.5m、4,952点で、高低差のRMSEは従来の0.0547mから0.0457mになった。同じLP地表の別位置との比較で、道路の実測横断勾配や精度保証を示さない。中心線の位置ずれ、橋梁、交差部、撮影後の改変による差は残る。

2.1km付近の道路線形補正後、2,060〜2,140mの横断標本を現行の描画中心・横断方向で再抽出した。前後の接続を保ち、2,040〜2,160mでは5m間隔の標本も使って両勾配と片勾配を再推定した。外れ値の影響を抑え、従来の推定へ滑らかにつなぐ。2.5mずらした64点のRMSEは0.0464mから0.0437mになった。この監査結果は手法の選定にも使用した。道路中心の縦断高は維持する。

```sh
uv run --no-project --with numpy --with pyproj python scripts/extract-shizuoka-road-crossfall.py --cache /path/to/lp-cache --from-station 2060 --to-station 2140 --output /path/to/train.csv
uv run --no-project --with numpy --with pyproj python scripts/extract-shizuoka-road-crossfall.py --cache /path/to/lp-cache --phase 2.5 --from-station 2060 --to-station 2140 --output /path/to/audit.csv
node scripts/derive-road-crossfall.mjs --check
node scripts/verify-road-crossfall.mjs
```

```sh
uv run --no-project --with numpy --with pyproj python scripts/extract-shizuoka-road-crossfall.py --cache /path/to/grid-cache --output docs/data/shizuoka-road-crossfall-samples.csv
uv run --no-project --with numpy --with pyproj python scripts/extract-shizuoka-road-crossfall.py --cache /path/to/grid-cache --phase 2.5 --output docs/data/shizuoka-road-crossfall-audit.csv
node scripts/derive-road-crossfall.mjs --check
node scripts/verify-road-crossfall.mjs
```

## 道路脇の横断補正量の上限制御

道路脇の横断補正は小さい高差をそのまま反映し、上限付近で滑らかに収束させる。補正範囲と道路・擁壁・隧道・山頂の保護条件は維持する。

生成用断面から2.5mずらした駅程で、描画面と静岡県LP地表の8m地点からの横断高差を照合した。中心線から12mと18mのRMSEはそれぞれ0.379→0.303m、0.342→0.286mになった。同じ公開地表の別位置との比較であり、現地測量精度は未確認。

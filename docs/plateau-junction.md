# 舞台芸術公園の案内付近の進入部

[静岡市 PLATEAU 2023年度](https://www.geospatial.jp/ckan/dataset/plateau-22100-shizuoka-shi-2023)の交通（道路）LOD1の2面を使用した。出典・利用条件は[道路区域の記録](plateau-road-areas.md)に記載する。案内付近の本線から公園側へ分かれる道路面を抽出し、現行の本線と接続した。公園内の全道路は対象に含めていない。

LOD1に標高はない。接合部は既存の本線高、奥は既存地形から推定した。舗装材質・色は既存道路を使用する。実際の舗装高、路面材質、進入部の現況は測量していない。柵の開口は外形と現行本線の交差から推定し、仮想柵は進入部外周の2m外側を通す。境界の接続部は既存の柵へつなぐ。現地観察に基づく1,200〜1,208mの風化した柵は残した。進入部との正確な位置関係は未測量。進入部内に重なる低木と汎用路側標は除外し、案内板の仮位置は近い道路外側へ寄せた。

[静岡県](https://www.pref.shizuoka.jp/kensei/shisetsu/bunka/1008861.html)は舞台芸術公園の所在地と施設を案内している。[SPACの公園案内](https://spac.or.jp/facilities/shizuoka-performing-arts-park)も参照した。抽出した道路面の管理区分と個々の接続先は未確認。

```sh
# Node.js、プロジェクトの依存パッケージ、PythonのShapely 2が必要
python3 scripts/derive-plateau-junction.py
node scripts/verify-plateau-junction.mjs
```

ローカル表示は `/bench/?preview-junction=1` で確認できる。

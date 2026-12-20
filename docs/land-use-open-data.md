# 日本平周辺の土地利用オープンデータ

## 出典と利用条件

- 国土交通省「国土数値情報 土地利用細分メッシュ」2021年度版（L03-b）。[公式データと仕様](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-L03-b-2021.html)にCC BY 4.0と明記されている。
- [国土数値情報利用規約](https://nlftp.mlit.go.jp/ksj/other/agreement_01.html)と[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)に従い、出典と加工を表示する。個別の利用申請は行っていない。原典作成時の国土地理院の使用承認番号は公式ページに記載されている。[地図の利用手続ナビ](https://service.gsi.go.jp/onestop/navi/nav3/)は承認済み測量成果の二次利用について説明している。
- 取得元は公式の世界測地系5238区画ZIP。SHA-256は生成ファイルの先頭に記録した。

## 反映範囲

道路周辺と余白を含む28行×27列の約100mメッシュを抽出し、森林、農用地、建物用地などの区分を地表色の弱い変化に反映した。区画間の色は滑らかに補間する。土地利用は衛星画像等による2021年度の判読区分で、現地の樹種、茶畑、道路縁、個々の施設を確定できない。林内に追加する樹木の配置も森林区分を優先し、農用地・建物用地等の中心では密度を抑える。道路際の樹木、標高、道路の縦断は変更していない。

配置検査では、林内の追加樹木候補が従来の961本から803本になった。土地利用の境界と樹木位置は推定で、実際の本数を示さない。

## 再生成

公式ページから `L03-b-21_5238-jgd2011_GML.zip` を取得し、次を実行する。ZIP本体はリポジトリに含めない。

```sh
python3 scripts/extract-land-use.py --archive /path/to/L03-b-21_5238-jgd2011_GML.zip --output nihondaira-world/src/landUseData.ts
node scripts/verify-land-use-tint.mjs
```

中心線や座標変換を変更した場合は抽出範囲を再確認する。

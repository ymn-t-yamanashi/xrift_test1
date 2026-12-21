import { Color } from 'three'
import type { ForestCommunity } from './vegetationMap'

// 植生図の群落に応じた景観用の色。現地の葉色の測定値ではない。
export const getForestCanopyColor = (
  community: ForestCommunity | null, species: 'conifer' | 'broadleaf', hue: number, lightness: number, imageTint = 0,
): Color => {
  const broadleaf = species === 'broadleaf'
  let h = broadleaf ? 0.27 + hue * 0.055 : 0.30 + hue * 0.04
  let s = broadleaf ? 0.36 : 0.46
  let l = broadleaf ? 0.66 + lightness * 0.1 : 0.55 + lightness * 0.09
  if (community === 'pine' && !broadleaf) {
    h -= 0.025
    s -= 0.05
    l += 0.025
  } else if (community === 'plantation' && !broadleaf) {
    h += 0.012
    l -= 0.025
  } else if (community === 'evergreen' && broadleaf) {
    h += 0.012
    l -= 0.035
  } else if (community === 'deciduous' && broadleaf) {
    h -= 0.035
    l += 0.025
  }
  // オルソ画像の相対色を小さな色相・明度補正として使う。画像の照明色は直接使わない。
  if (imageTint) {
    h += ((imageTint >> 4) - 8) * 0.0025
    l += ((imageTint & 15) - 8) * 0.005
  }
  return new Color().setHSL(h, s, Math.max(0, Math.min(1, l)))
}

// 遠景は樹冠と幹を一体描画するため、元の頂点色に弱い色補正を掛ける。
export const getDistantForestTint = (community: ForestCommunity | null, shade: number): Color => {
  switch (community) {
    case 'pine': return new Color().setRGB(shade * 1.04, shade, shade * 0.94)
    case 'plantation': return new Color().setRGB(shade * 0.96, shade * 0.98, shade)
    case 'evergreen': return new Color().setRGB(shade * 0.96, shade * 0.98, shade * 0.97)
    case 'deciduous': return new Color().setRGB(shade * 1.05, shade * 1.02, shade * 0.94)
    default: return new Color().setRGB(shade, shade, shade)
  }
}

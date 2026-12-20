import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: "export * from './roadPaint'",
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const paint = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const { ROAD_PAINT_WIDTH: width, ROAD_PAINT_HEIGHT: height } = paint
for (const base of [[236, 232, 215], [217, 120, 47]]) {
  const pixels = paint.createRoadPaintPixels(base)
  assert.equal(pixels.length, width * height * 4)
  assert.deepEqual(pixels, paint.createRoadPaintPixels(base), '塗装が再現できません')
  let exposed = 0, edgeExposed = 0, centerExposed = 0
  let edgeCount = 0, centerCount = 0
  const colors = new Set()
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const i = (y * width + x) * 4
    assert.equal(pixels[i + 3], 255)
    const worn = Math.abs(pixels[i] - pixels[i + 1]) < 12 && pixels[i] < 155
    if (worn) exposed += 1
    if (x < width * 0.1 || x >= width * 0.9) { edgeCount += 1; if (worn) edgeExposed += 1 }
    if (x >= width * 0.35 && x < width * 0.65) { centerCount += 1; if (worn) centerExposed += 1 }
    colors.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`)
  }
  assert.ok(exposed > 100 && exposed < width * height * 0.2, '露出量が不正です')
  assert.ok(edgeExposed / edgeCount > centerExposed / centerCount, '端部の摩耗が不足しています')
  assert.ok(colors.size > 30, '塗装の色差が不足しています')
  console.log(`塗装検証: RGB ${base.join(',')} / 舗装色露出 ${(100 * exposed / (width * height)).toFixed(2)}% / 端部・中央 ${(100 * edgeExposed / edgeCount).toFixed(2)}%・${(100 * centerExposed / centerCount).toFixed(2)}%`)
}

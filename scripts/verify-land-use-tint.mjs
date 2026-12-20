import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({
  stdin: {
    contents: "export * from './landUseTint'; export * from './landUseData'",
    resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
  },
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const { getLandUseTint, getWoodlandLandUseWeight, getForestLandUseCoverage, LAND_USE_ROWS: rows, LAND_USE_ROW_START: row0, LAND_USE_COL_START: col0 } =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)

const originLat = 34.9812895, originLon = 138.4385976
const lonScale = 111320 * Math.cos(originLat * Math.PI / 180)
const position = (row, col) => [
  (col / 800 + 100 - originLon) * lonScale,
  (originLat - row / 1200) * 111320,
]
const close = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-8)
assert.ok(rows.length > 0 && rows.every((row) => row.length === rows[0].length))
const counts = {}
for (let r = 0; r < rows.length; r += 1) {
  for (let c = 0; c < rows[r].length; c += 1) {
    const code = rows[r][c]
    counts[code] = (counts[code] ?? 0) + 1
    const tint = getLandUseTint(...position(row0 + r + 0.5, col0 + c + 0.5))
    assert.ok(tint.every((v) => Number.isFinite(v) && v >= 0.89 - 1e-8 && v <= 1.06 + 1e-8))
    const forest = getForestLandUseCoverage(...position(row0 + r + 0.5, col0 + c + 0.5))
    assert.ok(Math.abs(forest - (code === 'F' ? 1 : 0)) < 1e-8)
    const weight = getWoodlandLandUseWeight(...position(row0 + r + 0.5, col0 + c + 0.5))
    assert.ok(weight >= 0.1 - 1e-8 && weight <= 1 + 1e-8)
    if (code === 'F') {
      assert.ok(close(tint, [0.91, 1.04, 0.95]))
      assert.ok(Math.abs(weight - 1) < 1e-8)
    }
    if (code === 'A' || code === 'P' || code === 'B') assert.ok(Math.abs(weight - 0.1) < 1e-8)
    if (code === 'A') assert.ok(close(tint, [1.06, 1.02, 0.89]))
  }
}
assert.ok(counts.F > 0 && counts.A > 0 && counts.B > 0)
assert.ok(close(getLandUseTint(...position(row0 - 2, col0 - 2)), [1, 1, 1]))
assert.equal(getForestLandUseCoverage(...position(row0 - 2, col0 - 2)), 0)
const edgeA = getLandUseTint(...position(row0 + 4.5, col0 + 5 - 1e-6))
const edgeB = getLandUseTint(...position(row0 + 4.5, col0 + 5 + 1e-6))
assert.ok(close(edgeA, edgeB), '区画境界の色が不連続です')
console.log(`土地利用色検証成功: ${rows.length * rows[0].length}メッシュ / 森林${counts.F}・農用地${counts.A}・建物用地${counts.B}`)

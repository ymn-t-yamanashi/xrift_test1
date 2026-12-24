import assert from 'node:assert/strict'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'
const bundle = await build({ stdin: {
  contents: "export * from './vegetationMap'",
  resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname,
}, bundle: true, platform: 'node', format: 'esm', write: false })
const d = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))

const inside = (x, z, ring) => {
  let result = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j]
    if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) result = !result
  }
  return result
}
const near = (x, z, ring, margin) => {
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i], dx = b[0] - a[0], dz = b[1] - a[1]
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)))
    if ((x - a[0] - dx * t) ** 2 + (z - a[1] - dz * t) ** 2 < margin * margin) return true
  }
  return false
}
const reference = (x, z, area, margin) => {
  if (x < area.minX || x > area.maxX || z < area.minZ || z > area.maxZ) return false
  const rings = area.polygon[3]
  if (!inside(x, z, rings[0]) || rings.slice(1).some(r => inside(x, z, r))) return false
  return margin <= 0 || !rings.some(r => near(x, z, r, margin))
}
let checked = 0
for (const area of d.VEGETATION_AREAS) {
  for (const ring of area.polygon[3]) {
    for (let i = 0; i < ring.length; i += Math.max(1, Math.floor(ring.length / 5))) {
      const [x, z] = ring[i]
      for (const [dx, dz] of [[0, 0], [1.7, -2.1], [-3.1, 3.4], [10, 32]]) {
        for (const margin of [0, 0.5, 3, 32, 300, Infinity]) {
          assert.equal(d.isInsideVegetationArea(x + dx, z + dz, area, margin),
            reference(x + dx, z + dz, area, margin), '境界判定の一致')
          checked++
        }
      }
    }
  }
}
console.log(`植生境界の索引検証成功: ${checked}点`)

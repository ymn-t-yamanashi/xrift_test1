import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ entryPoints: [new URL('../nihondaira-world/src/warningSignPlate.ts', import.meta.url).pathname],
  bundle: true, format: 'esm', platform: 'node', write: false })
const { createWarningSignPlateGeometry } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
assert.throws(() => createWarningSignPlateGeometry(0), RangeError)
for (const radius of [0.28, 0.36]) {
  const geometry = createWarningSignPlateGeometry(radius)
  const box = geometry.boundingBox, p = geometry.getAttribute('position'), n = geometry.getAttribute('normal')
  assert.ok(Math.abs(box.max.x - radius) < radius * 0.03 && Math.abs(box.max.y - radius) < radius * 0.03)
  assert.ok(Math.abs(box.min.z + 0.0175) < 1e-6 && Math.abs(box.max.z - 0.0175) < 1e-6)
  let front = 0, back = 0, sides = 0
  for (let i = 0; i < p.count; i += 3) {
    const z = n.getZ(i)
    if (z > 0.99) front++
    else if (z < -0.99) back++
    else sides++
  }
  assert.ok(front > 0 && back > 0 && sides > 0, '標識板の裏面または側面がありません')
  geometry.dispose()
}
const world = await readFile(new URL('../nihondaira-world/src/World.tsx', import.meta.url), 'utf8')
assert.ok(world.includes('position={[0.43, 2.02, 0]}') && world.includes('position={[0, 2.02, 0]}'))
assert.ok(world.includes('position={[-0.267, 2.506, -0.003]}') && world.includes('position={[0.267, 2.506, 0.003]}'))
assert.ok(world.includes('position={[0.43, 1.05, -0.045]}') && world.includes('position={[0, 1.05, -0.045]}'))
assert.ok(world.includes('position={[x, 1.42, -0.045]}'), '標識の支柱が表示面に重なります')
console.log('警戒標識板の表裏・厚み・配置を検証成功')

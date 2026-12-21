import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const bundle = await build({ entryPoints: [new URL('../nihondaira-world/src/speedSignAssembly.ts', import.meta.url).pathname],
  bundle: true, format: 'esm', platform: 'node', write: false })
const { SPEED_SIGN_ASSEMBLY: s, createSpeedSignMountGeometry } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const front = s.plateThickness / 2
const back = -front
const bracketFront = s.bracketZ + s.bracketDepth / 2
const bracketBack = s.bracketZ - s.bracketDepth / 2
assert.ok(s.faceZ > front && s.faceZ - front < 0.003, '表示面と板の間隔')
assert.ok(Math.abs(bracketFront - back) < 1e-6, '固定金具と板の接合')
assert.ok(s.postZ + 0.032 >= bracketBack - 1e-6 && s.postZ < bracketBack, '支柱と金具の接合')
assert.ok(s.postTop > s.centerY + s.bracketOffsetY && s.postTop < s.centerY + s.radius)
assert.ok(s.lipDepth > s.plateThickness && s.lipThickness < s.radius / 10)
assert.ok(s.radius - s.faceSize * 122 / 256 < 0.002, '表示の円と板の半径')
const mount = createSpeedSignMountGeometry()
const bounds = mount.boundingBox
assert.ok(Math.abs(bounds.max.x - s.radius) < 1e-6 && Math.abs(bounds.max.y - s.radius) < 1e-6)
assert.ok(Math.abs(bounds.min.z - (s.bracketZ - s.bracketDepth / 2 - 0.006)) < 1e-6)
assert.ok(Math.abs(bounds.max.z - front) < 1e-6 && mount.getIndex() && mount.getAttribute('normal'))
mount.dispose()
const world = await readFile(new URL('../nihondaira-world/src/World.tsx', import.meta.url), 'utf8')
assert.ok(world.includes('<SpeedLimitSignAssembly x={-0.43} texture={speedTexture} />'))
assert.ok(world.includes('<SpeedLimitSignAssembly texture={texture} />'))
assert.ok(world.includes('transparent alphaTest={0.08} roughness={0.78}'))
assert.ok(world.includes('geometry={mount}'), '金属部品を共有メッシュで描画します')
console.log('最高速度標識の板・縁・支柱・固定金具を検証成功')

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const sourceDirectory = new URL('../nihondaira-world/src/', import.meta.url).pathname
const bundle = await build({
  stdin: {
    contents: "export { getGuardrailTerminalPostDistances, hasGuardrailAt } from './roadFixtures.ts'; export { ROUTE_LENGTH_METERS, TUNNEL } from './route.ts'; export * from './summitRoadRange'",
    resolveDir: sourceDirectory,
    sourcefile: 'guardrail-join-verification.mjs',
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
})
const moduleUrl = `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`
const { getGuardrailTerminalPostDistances, hasGuardrailAt, ROUTE_LENGTH_METERS, TUNNEL, SUMMIT_VIRTUAL_FENCE_FROM, SUMMIT_VIRTUAL_FENCE_TO } = await import(moduleUrl)
const leftTerminals = getGuardrailTerminalPostDistances(ROUTE_LENGTH_METERS, -1)
const rightTerminals = getGuardrailTerminalPostDistances(ROUTE_LENGTH_METERS, 1)

for (const distanceMeters of [0, 2940, 3060, 3160, 3250, 4180, 4240, 5250, TUNNEL.toMeters, SUMMIT_VIRTUAL_FENCE_FROM, SUMMIT_VIRTUAL_FENCE_TO, ROUTE_LENGTH_METERS]) {
  assert.ok(leftTerminals.includes(distanceMeters), `左側のガードレール終端に支柱がありません: ${distanceMeters}m`)
}
for (const distanceMeters of [0, 4180, 4990, 5050, 5320, TUNNEL.fromMeters, TUNNEL.toMeters, SUMMIT_VIRTUAL_FENCE_FROM, SUMMIT_VIRTUAL_FENCE_TO, ROUTE_LENGTH_METERS]) {
  assert.ok(rightTerminals.includes(distanceMeters), `右側のガードレール終端に支柱がありません: ${distanceMeters}m`)
}
assert.ok(!leftTerminals.includes(TUNNEL.fromMeters), '連続した柵欠落区間の継ぎ目に不要な終端支柱があります')

for (const [side, distances] of [[-1, leftTerminals], [1, rightTerminals]]) {
  assert.equal(new Set(distances).size, distances.length, `side ${side} の終端支柱が重複しています`)
  for (const distanceMeters of distances) {
    const before = distanceMeters > 0 && hasGuardrailAt(distanceMeters - 0.01, side)
    const after = distanceMeters < ROUTE_LENGTH_METERS && hasGuardrailAt(distanceMeters + 0.01, side)
    assert.notEqual(before, after, `side ${side} の${distanceMeters}mは終端ではありません`)
  }
}

const worldSource = readFileSync(new URL('../nihondaira-world/src/World.tsx', import.meta.url), 'utf8')
assert.match(worldSource, /getGuardrailTerminalPostDistances\(ROUTE_LENGTH_METERS, side\)/)
assert.match(worldSource, /stations\.set\(`\$\{side\}:\$\{distanceMeters\}`/)

console.log(`ガードレール終端を検証しました。左${leftTerminals.length}箇所、右${rightTerminals.length}箇所に支持位置があります。`)

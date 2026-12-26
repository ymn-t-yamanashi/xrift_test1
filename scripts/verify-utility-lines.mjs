import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const world = await readFile(new URL('../nihondaira-world/src/World.tsx', import.meta.url), 'utf8')
assert.doesNotMatch(world, /\bUtilityPoles\b|\bcreateUtilityLayout\b|\bcreateUtilityWireGeometry\b|\bUTILITY_POLE_HEIGHT\b/)
console.log('電柱・架空線の除去検証成功: World.tsxに配置処理なし')

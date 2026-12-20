import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseWorldConfig } from '../nihondaira-world/node_modules/@xrift/sdk/dist/esm/index.js'

const config = parseWorldConfig(readFileSync(new URL('../nihondaira-world/xrift.json', import.meta.url), 'utf8'))
assert.equal(config.physics?.allowFly, true, 'フライ移動が無効です')
assert.equal(config.physics?.allowInfiniteJump, false, '無限ジャンプは無効にします')
assert.equal(config.physics?.gravity, 9.81)
assert.equal(config.physics?.respawnThreshold, -60)
console.log('XRift SDKの物理設定照合成功: フライ有効・無限ジャンプ無効')

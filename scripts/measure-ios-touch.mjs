import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, cp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'

const execute = promisify(execFile)
const device = process.argv[2]
if (process.platform !== 'darwin' || !device || !/^[0-9a-f-]{36}$/i.test(device)) {
  throw new Error('使い方: node scripts/measure-ios-touch.mjs <起動済みシミュレータのUUID>')
}
const devices = JSON.parse((await execute('xcrun', ['simctl', 'list', 'devices', 'booted', '--json'])).stdout)
if (!Object.values(devices.devices).flat().some(entry => entry.udid === device && entry.state === 'Booted')) {
  throw new Error('指定されたシミュレータは起動していません')
}
const root = fileURLToPath(new URL('../', import.meta.url))
const world = join(root, 'nihondaira-world')
const temp = await mkdtemp(join(tmpdir(), 'world-touch-'))
const finder = createServer()
await new Promise(resolve => finder.listen(0, '127.0.0.1', resolve))
const port = finder.address().port
await new Promise(resolve => finder.close(resolve))
let vite, logs = ''
try {
  await cp(join(root, 'scripts/ios-touch-test'), temp, { recursive: true })
  await writeFile(join(temp, 'LocalConfig.swift'), `enum LocalConfig { static let url = "http://127.0.0.1:${port}/" }\n`)
  await execute('xcodegen', ['generate', '--spec', join(temp, 'project.yml'), '--project', temp])
  vite = spawn(process.execPath, [join(world, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1',
    '--port', String(port), '--strictPort'], { cwd: world, stdio: ['ignore', 'pipe', 'pipe'] })
  for (const stream of [vite.stdout, vite.stderr]) stream.on('data', chunk => { logs = (logs + chunk).slice(-4000) })
  let ready = false
  for (let attempt = 0; attempt < 120 && vite.exitCode === null; attempt++) {
    try { ready = (await fetch(`http://127.0.0.1:${port}/`)).ok } catch {}
    if (ready) break
    await delay(250)
  }
  if (!ready) throw new Error('Viteを起動できません: ' + logs)
  try {
    const resultPath = join(temp, 'Touch.xcresult')
    await execute('xcodebuild', ['-project', join(temp, 'WorldTouchTest.xcodeproj'), '-scheme', 'WorldTouchHost',
      '-destination', 'id=' + device, '-parallel-testing-enabled', 'NO',
      '-derivedDataPath', join(temp, 'build'), '-resultBundlePath', resultPath, 'test'],
    { timeout: 600000, maxBuffer: 30_000_000 })
    const summary = JSON.parse((await execute('xcrun', ['xcresulttool', 'get', 'test-results', 'summary',
      '--path', resultPath])).stdout)
    if (summary.totalTestCount !== 1 || summary.passedTests !== 1 || summary.failedTests !== 0) {
      throw new Error('タッチテストの結果が不足しています: ' + JSON.stringify(summary))
    }
    console.log('iOSシミュレータのタッチ移動・解放後停止を確認しました')
  } catch (error) {
    throw new Error('iOSタッチ検証失敗 ' + error.message + '\n' + String(error.stdout ?? '').slice(-7000) + '\n' + String(error.stderr ?? '').slice(-2000))
  }
} finally {
  vite?.kill('SIGTERM')
  await rm(temp, { recursive: true, force: true })
}

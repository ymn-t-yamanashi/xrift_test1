import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

// 起動済みの iOS シミュレータの Safari で、ローカルの描画検証を行う。
const execute = promisify(execFile)
const device = process.argv[2]
const endurance = process.argv.includes('--endurance')
const prewarmRoute = process.argv.includes('--prewarm-route')
const tunnelComparison = process.argv.includes('--tunnel-comparison')
const tunnel = process.argv.includes('--tunnel') || tunnelComparison
const expectedStationCount = tunnelComparison ? 5 : 3
const motion = process.argv.includes('--motion-walk') ? 'walk' : 'fly'
if (process.argv.includes('--motion-walk') && process.argv.includes('--motion-fly')) {
  throw new Error('徒歩・飛行の計測方式は1つだけ指定してください')
}
if (process.platform !== 'darwin' || !device || !/^[0-9a-f-]{36}$/i.test(device)) {
  throw new Error('使い方: node scripts/measure-ios-simulator.mjs <起動済みシミュレータのUUID> [--endurance] [--prewarm-route] [--motion-walk|--motion-fly] [--tunnel|--tunnel-comparison]')
}
const devices = JSON.parse((await execute('xcrun', ['simctl', 'list', 'devices', 'booted', '--json'])).stdout)
if (!Object.values(devices.devices).flat().some(entry => entry.udid === device && entry.state === 'Booted')) {
  throw new Error('指定されたシミュレータは起動していません')
}
const root = fileURLToPath(new URL('../', import.meta.url))
const world = join(root, 'nihondaira-world')
const token = randomBytes(16).toString('hex')
let resolveReport, rejectReport, vite, timer
const reportPromise = new Promise((resolve, reject) => { resolveReport = resolve; rejectReport = reject })
let origin
const receiver = createServer((request, response) => {
  response.setHeader('Access-Control-Allow-Origin', origin ?? 'null')
  if (request.method !== 'POST' || request.url !== '/report/' + token || request.headers.origin !== origin) {
    response.writeHead(404).end()
    return
  }
  let body = ''
  request.on('data', chunk => { body += chunk; if (body.length > 2_000_000) request.destroy() })
  request.on('end', () => {
    try {
      const report = JSON.parse(body)
      if (report.error) {
        console.error('iOSシミュレータ計測エラー:', JSON.stringify(report))
        throw new Error(report.error)
      }
      if (!Array.isArray(report.results) || report.results.length !== expectedStationCount
        || report.guardrailChecks?.length !== 6 || !Number.isFinite(report.mobileEstimate?.totalBytes)
        || !Number.isFinite(report.gpuMemory?.peak) || !Number.isFinite(report.gpuMemory?.framebufferEstimate)
        || (prewarmRoute && (!report.routePrewarm?.ready || !Number.isFinite(report.routePrewarm.durationMs)
          || !Array.isArray(report.routePrewarm.distances) || report.routePrewarm.distances.length < 2))) {
        throw new Error('描画検証結果が不足しています')
      }
      response.writeHead(200).end('ok')
      resolveReport(report)
    } catch (error) { response.writeHead(400).end(); rejectReport(error) }
  })
})
const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)))
const close = server => new Promise(resolve => server.close(resolve))
const portFinder = createServer()
const port = await listen(portFinder)
await close(portFinder)
origin = 'http://127.0.0.1:' + port
const reportPort = await listen(receiver)
let logs = ''
try {
  vite = spawn(process.execPath, [join(world, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1',
    '--port', String(port), '--strictPort'], { cwd: world, stdio: ['ignore', 'pipe', 'pipe'] })
  for (const stream of [vite.stdout, vite.stderr]) stream.on('data', chunk => { logs = (logs + chunk).slice(-4000) })
  vite.on('error', rejectReport)
  vite.on('exit', code => rejectReport(new Error('Viteが終了しました: ' + code)))
  let ready = false
  for (let attempt = 0; attempt < 120 && vite.exitCode === null; attempt++) {
    try { ready = (await fetch(origin + '/bench/')).ok } catch {}
    if (ready) break
    await delay(250)
  }
  if (!ready) throw new Error('Viteを起動できません: ' + logs)
  const url = new URL(origin + '/bench/')
  for (const [key, value] of Object.entries({ native: '1', quick: '1', memory: '1', motion,
    'guardrail-physics': '1', report: 'http://127.0.0.1:' + reportPort + '/report/' + token })) {
    url.searchParams.set(key, value)
  }
  if (endurance) url.searchParams.set('endurance', '1')
  if (prewarmRoute) url.searchParams.set('prewarm-route', '1')
  if (tunnel) url.searchParams.set('tunnel', '1')
  if (tunnelComparison) url.searchParams.set('tunnel-comparison', '1')
  await execute('xcrun', ['simctl', 'openurl', device, url.href])
  timer = setTimeout(() => rejectReport(new Error('Safariの計測結果を受信できませんでした')), 300000)
  const report = await reportPromise
  console.log(JSON.stringify({ device, scope: 'iOSシミュレータのSafari・実機の保証なし', endurance, prewarmRoute, tunnel, tunnelComparison, motion,
    viewport: report.viewport, pixelRatio: report.pixelRatio, renderer: report.native?.renderer,
    routePrewarm: report.routePrewarm,
    gpuMemory: report.gpuMemory, mobileEstimate: report.mobileEstimate, shaderErrors: report.shaderErrors,
    guardrailChecks: report.guardrailChecks, results: report.results }, null, 2))
  if (report.shaderErrors?.length || report.mobileEstimate.totalBytes > 60_000_000
    || report.gpuMemory.peak + report.gpuMemory.framebufferEstimate > 100_000_000
    || report.guardrailChecks.some(check => !Number.isFinite(check.hitDistance) || Math.abs(check.hitDistance - 0.52) > 0.02)) {
    process.exitCode = 1
  }
} finally {
  clearTimeout(timer)
  vite?.kill('SIGTERM')
  await close(receiver)
}

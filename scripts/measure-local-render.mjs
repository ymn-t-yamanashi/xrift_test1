import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtemp, rm, access } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { assessNativeRender } from './render-assessment.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const quick = process.argv.includes('--native-quick')
const throughput = process.argv.includes('--native-throughput')
const native = quick || throughput || process.argv.includes('--native')
const durationIndex = process.argv.indexOf('--duration-ms')
const durationMs = durationIndex < 0 ? undefined : Number(process.argv[durationIndex + 1])
if (durationIndex >= 0 && (!native || !Number.isInteger(durationMs) || durationMs < 5000 || durationMs > 3_000_000))
  throw new Error('--duration-ms はネイティブ計測で5000〜3000000msを指定してください')
const tunnelComparison = process.argv.includes('--tunnel-comparison')
if (tunnelComparison && !native) throw new Error('--tunnel-comparison にはネイティブ計測モードが必要です')
if (process.argv.includes('--scene-tree') && !quick) throw new Error('--scene-tree は予備計測専用です')
const traceIndex = process.argv.indexOf('--chrome-trace')
const tracePath = traceIndex < 0 ? null : process.argv[traceIndex + 1]
if (traceIndex >= 0 && (!native || !tracePath || tracePath.startsWith('--')))
  throw new Error('--chrome-trace にはネイティブ計測と出力先が必要です')
const traceFile = tracePath ? resolve(tracePath) : null
const traceGpuScheduler = process.argv.includes('--trace-gpu-scheduler')
if (traceGpuScheduler && !traceFile) throw new Error('--trace-gpu-scheduler には --chrome-trace が必要です')
const traceCpuProfile = process.argv.includes('--trace-cpu-profile')
if (traceCpuProfile && !traceFile) throw new Error('--trace-cpu-profile には --chrome-trace が必要です')
const traceFirst = process.argv.includes('--trace-first')
if (traceFirst && (!traceFile || !throughput || quick))
  throw new Error('--trace-first には --native-throughput と --chrome-trace が必要です')
const stationIndex = process.argv.indexOf('--station')
const stationOverride = stationIndex < 0 ? undefined : Number(process.argv[stationIndex + 1])
if (stationIndex >= 0 && (!native || !Number.isFinite(stationOverride) || stationOverride < 0 || stationOverride > 6985.531))
  throw new Error('--station にはネイティブ計測で0〜6985.531mを指定してください')
const stationRepetitionsIndex = process.argv.indexOf('--station-repetitions')
const stationRepetitions = stationRepetitionsIndex < 0 ? undefined : Number(process.argv[stationRepetitionsIndex + 1])
if (stationRepetitionsIndex >= 0 && (!native || quick || stationOverride === undefined
  || !Number.isInteger(stationRepetitions) || stationRepetitions < 1 || stationRepetitions > 12))
  throw new Error('--station-repetitions は非予備ネイティブ計測の駅程指定とともに1〜12を指定してください')
const routeWindowIndex = process.argv.indexOf('--route-window')
const routeWindow = routeWindowIndex < 0 ? undefined : process.argv[routeWindowIndex + 1]?.split(':').map(Number)
if (routeWindowIndex >= 0 && (!routeWindow || routeWindow.length !== 2 || !routeWindow.every(Number.isFinite)
  || routeWindow[0] < 0 || routeWindow[1] > 6985.531 || routeWindow[0] >= routeWindow[1]
  || stationRepetitions === undefined || stationOverride === undefined))
  throw new Error('--route-window は--stationと--station-repetitionsとともに開始:終了駅程を指定してください')
const forestCellSizeIndex = process.argv.indexOf('--forest-cell-size')
const forestCellSize = forestCellSizeIndex < 0 ? undefined : Number(process.argv[forestCellSizeIndex + 1])
if (forestCellSizeIndex >= 0 && ![64, 96].includes(forestCellSize))
  throw new Error('--forest-cell-size は64または96を指定してください')
const terrainBatchSizeIndex = process.argv.indexOf('--terrain-batch-size')
const terrainBatchSize = terrainBatchSizeIndex < 0 ? undefined : Number(process.argv[terrainBatchSizeIndex + 1])
if (terrainBatchSizeIndex >= 0 && ![384, 480].includes(terrainBatchSize))
  throw new Error('--terrain-batch-size は384または480を指定してください')
const izuChunkSizeIndex = process.argv.indexOf('--izu-chunk-size')
const izuChunkSize = izuChunkSizeIndex < 0 ? undefined : Number(process.argv[izuChunkSizeIndex + 1])
if (izuChunkSizeIndex >= 0 && ![20, 40, 80].includes(izuChunkSize))
  throw new Error('--izu-chunk-size は20、40、80のいずれかを指定してください')
const traceDiagnostic = !!traceFile || process.argv.includes('--frame-trace')
const disableShaderErrorCheck = process.argv.includes('--disable-shader-error-check')
if (disableShaderErrorCheck && !traceDiagnostic)
  throw new Error('--disable-shader-error-check はフレーム診断と併用してください')
const precompileScene = process.argv.includes('--precompile-scene')
if (precompileScene && !traceDiagnostic)
  throw new Error('--precompile-scene はフレーム診断と併用してください')
const prewarmRoute = process.argv.includes('--prewarm-route')
if (prewarmRoute && !native)
  throw new Error('--prewarm-route はネイティブ計測と併用してください')
if (traceFile) {
  try { await access(traceFile); throw new Error('トレース出力先が既に存在します') }
  catch (error) { if (error.code !== 'ENOENT') throw error }
}
const fullQuality = process.argv.includes('--full-quality') || ['--shadow-validate', '--shadow-cache', '--shadow-always'].some(flag => process.argv.includes(flag))
if (fullQuality && process.argv.includes('--mobile')) throw new Error('高品質版と省メモリ版は併用できません')
if (quick && throughput) throw new Error('予備計測と長時間制限解除は併用できません')
const motion = process.argv.includes('--motion-walk') ? 'walk' : process.argv.includes('--motion-fly') ? 'fly' : null
if (motion && (!native || (process.argv.includes('--motion-walk') && process.argv.includes('--motion-fly'))))
  throw new Error('移動計測にはネイティブGPUモードと移動方式1つが必要です')
const motionSpeedIndex = process.argv.indexOf('--motion-speed')
const motionSpeed = motionSpeedIndex < 0 ? undefined : Number(process.argv[motionSpeedIndex + 1])
if (motionSpeedIndex >= 0 && (!motion || !Number.isFinite(motionSpeed) || motionSpeed <= 0 || motionSpeed > 1000))
  throw new Error('--motion-speed は移動計測とともに0より大きく1000以下のm/sを指定してください')
if (native && ['--walking', '--jump', '--diagnose', '--shadow-validate'].some(flag => process.argv.includes(flag)))
  throw new Error('--native は徒歩・診断・影比較モードと併用できません')
const world = join(root, 'nihondaira-world')
const chrome = process.env.CHROME_PATH || (process.platform === 'darwin'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/google-chrome')
await access(chrome).catch(() => { throw new Error('Chromeが見つかりません。CHROME_PATHを指定してください。') })

const listen = (server) => new Promise((resolveListen, reject) => {
  server.once('error', reject)
  server.listen(0, '127.0.0.1', () => resolveListen(server.address().port))
})
const close = (server) => new Promise((resolveClose) => server.close(resolveClose))
const portFinder = createServer()
const port = await listen(portFinder)
await close(portFinder)

const token = randomBytes(16).toString('hex')
let acceptReport
let rejectReport
const reportPromise = new Promise((resolveReport, reject) => { acceptReport = resolveReport; rejectReport = reject })
const receiver = createServer((request, response) => {
  response.setHeader('Access-Control-Allow-Origin', `http://127.0.0.1:${port}`)
  if (request.method !== 'POST' || request.url !== `/report/${token}`
    || request.headers.origin !== `http://127.0.0.1:${port}`) {
    response.writeHead(404).end()
    return
  }
  let body = ''
  request.on('data', (chunk) => {
    body += chunk
    if (body.length > 100000) request.destroy()
  })
  request.on('end', () => {
    try {
      const report = JSON.parse(body)
      if (report.error) throw new Error(report.error + (report.details ? `\n${JSON.stringify(report.details)}` : ''))
      if (report.loading?.streamingError) throw new Error('経路ストリーミングに失敗しました: ' + report.loading.streamingError)
      if (process.argv.includes('--guardrail-physics') && (report.guardrailChecks?.length !== 6
        || report.guardrailChecks.some(({ hitDistance }) => !Number.isFinite(hitDistance) || Math.abs(hitDistance - 0.52) > 0.02)))
        throw new Error('防護柵の衝突検証に失敗しました: ' + JSON.stringify(report.guardrailChecks))
      if (report.shaderErrors?.length) throw new Error('シェーダーのコンパイルに失敗しました: ' + JSON.stringify(report.shaderErrors))
      if (!fullQuality && process.argv.includes('--memory')
        && (!Number.isFinite(report.mobileEstimate?.totalBytes) || report.mobileEstimate.totalBytes > 60_000_000
          || !Number.isFinite(report.gpuMemory?.peak) || !Number.isFinite(report.gpuMemory?.framebufferEstimate)
          || report.gpuMemory.peak + report.gpuMemory.framebufferEstimate > 100_000_000)) {
        throw new Error('モバイルGPUメモリ予算を超過、または計測できませんでした: '
          + JSON.stringify({ estimate: report.mobileEstimate, gpu: report.gpuMemory }))
      }
      if (process.argv.includes('--shadow-validate') && (!report.shadowValidation
        || report.shadowValidation.staticDifference > 0 || report.shadowValidation.movingDifference <= 0)) {
        throw new Error('影の再利用検証に失敗しました: ' + JSON.stringify(report.shadowValidation))
      }
      if (process.argv.includes('--walking')) {
        if (report.walkingChecks?.length !== 6 || report.walkingChecks.some((check) =>
          !check.settled || ![check.groundError, check.walkedMeters, check.forwardMeters, check.stopDrift].every(Number.isFinite)
          || check.groundError > 0.3 || check.walkedMeters < 4 || check.walkedMeters > 12
          || check.forwardMeters < 2.5 || check.stopDrift > 3
          || !check.stableWhileStopped || !Number.isFinite(check.stopGroundError) || check.stopGroundError > 0.3
          || !Number.isFinite(check.stopVerticalSpeed) || Math.abs(check.stopVerticalSpeed) >= 0.3
          || !Number.isFinite(check.hudPeakSpeed) || check.hudPeakSpeed < 1
          || !Number.isFinite(check.hudStoppedSpeed) || check.hudStoppedSpeed > 0.5
          || !Number.isFinite(check.settleDetails?.horizontalError)
          || check.settleDetails.horizontalError >= (check.station === report.walkingChecks[0].station ? 1.25 : 0.75))) {
          throw new Error('徒歩検証に失敗しました: ' + JSON.stringify(report.walkingChecks))
        }
        if (process.argv.includes('--jump') && [1, 5].some((index) =>
          !report.walkingChecks[index]?.sdkGroundedWhileStopped || !(report.walkingChecks[index]?.jumpHeight > 0.1))) {
          throw new Error('道路・駐車場のジャンプ検証に失敗しました: ' + JSON.stringify(report.walkingChecks))
        }
        response.writeHead(200).end('ok')
        acceptReport(report)
        return
      }
      if (precompileScene && (!report.shaderPrecompile?.ready || report.shaderPrecompile.error
        || !Number.isFinite(report.shaderPrecompile.durationMs)
        || !Number.isInteger(report.shaderPrecompile.programCount) || report.shaderPrecompile.programCount <= 0)) {
        throw new Error('シーンの事前コンパイル検証に失敗しました: ' + JSON.stringify(report.shaderPrecompile))
      }
      if (prewarmRoute && (!report.routePrewarm?.ready || !Number.isFinite(report.routePrewarm.durationMs)
        || !Array.isArray(report.routePrewarm.distances) || report.routePrewarm.distances.length < 2)) {
        throw new Error('経路の事前描画検証に失敗しました: ' + JSON.stringify(report.routePrewarm))
      }
      const baseStationCount = tunnelComparison ? 5 : 3
      const stationCount = traceFirst ? 1 : stationRepetitions ?? (stationOverride !== undefined ? 1 : baseStationCount * (native && !quick ? 3 : 1))
      const activeRoute = report.loading?.world
      const expectedRoadsideChecks = [3365, 3580, 5910].filter(distance => !activeRoute
        || (distance >= activeRoute.startDistanceMeters && distance <= activeRoute.endDistanceMeters)).length * 6
      if (!Array.isArray(report.results) || report.results.length !== stationCount
        || report.results.some(({ metrics }) => !Number.isFinite(metrics?.frameMeanMs) || metrics.drawCalls <= 0)
        || (routeWindow && report.results.some(({ routeWindow: measured }) => !Number.isInteger(measured?.frames)
          || measured.frames <= 0 || !Number.isInteger(measured?.overBudgetCount) || measured.overBudgetCount < 0))
        || report.collisionChecks?.length !== stationCount || report.collisionChecks.some(({ roadError, terrainError }) =>
          roadError === null || terrainError === null || roadError > 0.25 || terrainError > 1.5)
        || report.shadowChecks?.length !== stationCount || report.shadowChecks.some(({ anchorError, directionAgreement, enabled, mapReady }) =>
          directionAgreement < 0.99999 || (enabled && (anchorError > 0.1 || !mapReady)))
        || report.horizonChecks?.length !== 2 || report.horizonChecks.some(({ error }) => error === null || error > 0.1)
        || report.roadsideChecks?.length !== expectedRoadsideChecks || report.roadsideChecks.some(({ error }) => error === null || error > 1)) {
        throw new Error('描画計測結果が不正です: ' + JSON.stringify({ loading: report.loading, results: report.results, collisions: report.collisionChecks, shadows: report.shadowChecks, horizon: report.horizonChecks, roadside: report.roadsideChecks, memory: report.mobileEstimate, gpuMemory: report.gpuMemory }))
      }
      response.writeHead(200).end('ok')
      acceptReport(report)
    } catch (error) {
      response.writeHead(400).end()
      rejectReport(error)
    }
  })
})
const reportPort = await listen(receiver)
const profile = await mkdtemp(join(tmpdir(), 'nihondaira-render-bench-'))
let vite, browser, timer
let logs = ''
const capture = (processHandle) => {
  for (const stream of [processHandle.stdout, processHandle.stderr]) stream?.on('data', (chunk) => {
    logs = (logs + chunk.toString()).slice(-8000)
  })
  processHandle.on('error', (error) => rejectReport(error))
}
const stop = async (processHandle) => {
  if (!processHandle || processHandle.exitCode !== null || processHandle.signalCode !== null) return
  const exited = new Promise((resolveExit) => processHandle.once('exit', resolveExit))
  processHandle.kill('SIGTERM')
  await Promise.race([exited, delay(4000)])
  if (processHandle.exitCode === null && processHandle.signalCode === null) {
    processHandle.kill('SIGKILL')
    await exited
  }
}
try {
  vite = spawn(process.execPath, [join(world, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1',
    '--port', String(port), '--strictPort'], { cwd: world, stdio: ['ignore', 'pipe', 'pipe'] })
  capture(vite)
  let ready = false
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (vite.exitCode !== null) throw new Error('Viteが終了しました')
    try { ready = (await fetch(`http://127.0.0.1:${port}/bench/`)).ok } catch {}
    if (ready) break
    await delay(250)
  }
  if (!ready) throw new Error('Viteの起動を確認できません')
  const endpoint = `http://127.0.0.1:${reportPort}/report/${token}`
  const browserUrl = new URL(`http://127.0.0.1:${port}/bench/`)
  browserUrl.searchParams.set('report', endpoint)
  for (const [flag, key, value] of [
    ['--walking', 'walking', '1'], ['--jump', 'jump', '1'], ['--diagnose', 'diagnose', '1'],
    ['--shadow-cache', 'shadow-cache', 'cache'], ['--shadow-always', 'shadow-cache', 'always'],
    ['--shadow-validate', 'shadow-cache', 'validate'], ['--width-transition', 'width-transition', '1'],
    ['--vegetation', 'vegetation', '1'], ['--hillside', 'hillside', '1'], ['--orchard', 'orchard', '1'],
    ['--tunnel', 'tunnel', '1'], ['--thicket', 'thicket', '1'],
  ]) if (process.argv.includes(flag)) browserUrl.searchParams.set(key, value)
  if (tunnelComparison) {
    browserUrl.searchParams.set('tunnel', '1')
    browserUrl.searchParams.set('tunnel-comparison', '1')
  }
  if (native) browserUrl.searchParams.set('native', '1')
  if (process.argv.includes('--memory')) browserUrl.searchParams.set('memory', '1')
  if (process.argv.includes('--mobile')) browserUrl.searchParams.set('mobile', '1')
  if (fullQuality) browserUrl.searchParams.set('full', '1')
  if (process.argv.includes('--draw-breakdown')) browserUrl.searchParams.set('diagnose', '1')
  if (process.argv.includes('--frame-trace') || traceFile) browserUrl.searchParams.set('frame-trace', '1')
  if (traceFirst) browserUrl.searchParams.set('trace-first', '1')
  if (disableShaderErrorCheck) browserUrl.searchParams.set('disable-shader-error-check', '1')
  if (precompileScene) browserUrl.searchParams.set('precompile-scene', '1')
  if (prewarmRoute) browserUrl.searchParams.set('prewarm-route', '1')
  if (stationOverride !== undefined) {
    browserUrl.searchParams.set('station', String(stationOverride))
    if (stationRepetitions === undefined) browserUrl.searchParams.set('single-station', '1')
  }
  if (stationRepetitions !== undefined) browserUrl.searchParams.set('station-repetitions', String(stationRepetitions))
  if (routeWindow !== undefined) browserUrl.searchParams.set('route-window', routeWindow.join(':'))
  if (forestCellSize !== undefined) browserUrl.searchParams.set('forest-cell-size', String(forestCellSize))
  if (terrainBatchSize !== undefined) browserUrl.searchParams.set('terrain-batch-size', String(terrainBatchSize))
  if (izuChunkSize !== undefined) browserUrl.searchParams.set('izu-chunk-size', String(izuChunkSize))
  if (process.argv.includes('--scene-tree')) browserUrl.searchParams.set('scene-tree', '1')
  if (process.argv.includes('--guardrail-physics')) browserUrl.searchParams.set('guardrail-physics', '1')
  if (quick) browserUrl.searchParams.set('quick', '1')
  if (throughput) browserUrl.searchParams.set('throughput', '1')
  if (durationMs !== undefined) browserUrl.searchParams.set('duration-ms', String(durationMs))
  if (motion) browserUrl.searchParams.set('motion', motion)
  if (motionSpeed !== undefined) browserUrl.searchParams.set('motion-speed', String(motionSpeed))
  browser = spawn(resolve(chrome), ['--headless', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    ...(traceFile ? ['--trace-startup-format=json', `--trace-startup=${[
      'v8', 'disabled-by-default-v8.gc', 'devtools.timeline', 'blink.user_timing',
      ...(traceGpuScheduler ? ['toplevel', 'sequence_manager', 'renderer.scheduler', 'gpu', 'disabled-by-default-gpu.service', 'viz'] : []),
      ...(traceCpuProfile ? ['disabled-by-default-v8.cpu_profiler'] : []),
    ].join(',')}`,
      `--trace-startup-duration=${quick ? 20 : 45}`, `--trace-startup-file=${traceFile}`] : []),
    ...(native ? ['--enable-gpu', ...(quick || throughput ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [])]
      : ['--disable-gpu-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
    '--window-size=1280,800', `--user-data-dir=${profile}`, browserUrl.href], { stdio: ['ignore', 'pipe', 'pipe'] })
  capture(browser)
  browser.on('exit', (code) => rejectReport(new Error(`Chromeが計測前に終了しました (${code})`)))
  timer = setTimeout(() => rejectReport(new Error('描画計測が時間内に完了しませんでした')),
    native ? Math.max(900000, (durationMs ?? 0) + 600000) : 240000)
  const report = await reportPromise
  // 最初の地点の診断でも、Chromeがトレースを保存するまで待つ。
  if (traceFile) {
    let saved = false
    for (let attempt = 0; attempt < 240; attempt++) {
      try { await access(traceFile); saved = true; break } catch {}
      await delay(250)
    }
    if (!saved) throw new Error('Chromeのトレース保存を確認できませんでした')
  }
  if (native) {
    const budgetMs = 1000 / 240
    const assessment = traceDiagnostic ? 'hold' : assessNativeRender(report.results, { quick, hardware: report.native?.hardware })
    const scope = tunnelComparison ? 'トンネル前後5地点' : motion ? (motion === 'walk' ? '徒歩速度の移動カメラ' : '飛行速度の移動カメラ') : '固定3地点'
    const sampleScope = traceFirst ? '・1地点・診断'
      : stationRepetitions !== undefined ? `・1地点・${stationRepetitions}回`
      : stationOverride !== undefined ? (quick ? '・1地点・予備計測' : '・1地点・1回')
      : quick ? '・予備計測' : '・各3回'
    report.assessment = { budgetMs, scope: scope + sampleScope + (throughput ? '・制限解除指定' : '') + (traceDiagnostic ? '・トレース診断' : ''),
      result: assessment === 'pass' ? (throughput ? '制限解除指定の計測範囲で達成' : '計測範囲で達成')
        : assessment === 'hold' ? '判定保留' : '計測範囲で未達' }
    if (!report.native?.hardware || (!quick && !traceDiagnostic && !report.assessment.result.endsWith('計測範囲で達成'))) process.exitCode = 2
  }
  console.log(JSON.stringify(report, null, 2))
} catch (error) {
  console.error(error.message, '\n', logs)
  process.exitCode = 1
} finally {
  clearTimeout(timer)
  await stop(browser)
  await stop(vite)
  await close(receiver)
  await rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 })
}

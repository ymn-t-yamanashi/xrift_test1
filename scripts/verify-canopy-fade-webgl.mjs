import { spawn } from 'node:child_process'
import { mkdtemp, rm, access } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

const chrome = process.env.CHROME_PATH || (process.platform === 'darwin'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/google-chrome')
await access(chrome)
const bundle = await build({ stdin: { resolveDir: new URL('../nihondaira-world/src/', import.meta.url).pathname, contents: `
  import { AmbientLight, BoxGeometry, DirectionalLight, DoubleSide, InstancedMesh, Matrix4, MeshStandardMaterial,
    OrthographicCamera, PlaneGeometry, PointLight, Scene, Vector3, WebGLRenderer } from 'three'
  import { createCanopyFadeMaterials } from './canopyFade'
  import { bakeTreeBillboard, createTreeBillboardMaterial } from './treeBillboard'
  const run = () => {
    const renderer = new WebGLRenderer({ antialias: false, preserveDrawingBuffer: true })
    renderer.setSize(128, 128)
    const errors = [], compiled = new Set()
    renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
      errors.push([gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment)].join('\\n'))
    }
    const scene = new Scene(), camera = new OrthographicCamera(-1.5, 1.5, 1.5, -1.5, 0.1, 30)
    camera.position.z = 5
    scene.add(new AmbientLight(0xffffff, 2))
    const sun = new DirectionalLight(0xffffff, 2), point = new PointLight(0xffffff, 20)
    sun.position.set(0, 3, 5); point.position.set(0, 2, 4)
    sun.castShadow = point.castShadow = true
    sun.shadow.mapSize.set(64, 64); point.shadow.mapSize.set(64, 64)
    scene.add(sun, point)
    const position = new Vector3(), base = new MeshStandardMaterial({ side: DoubleSide })
    const materials = createCanopyFadeMaterials(base, base, base, position, 90, true, 160)
    const roles = ['detail', 'near', 'far']
    for (const role of roles) for (const kind of ['surface', 'depth', 'distance']) {
      const material = materials[role][kind], previous = material.onBeforeCompile
      material.onBeforeCompile = function (...args) { compiled.add(role + ':' + kind); return previous.apply(this, args) }
    }
    const mesh = new InstancedMesh(new PlaneGeometry(2, 2), materials.detail.surface, 1)
    mesh.setMatrixAt(0, new Matrix4()); mesh.castShadow = mesh.receiveShadow = true
    scene.add(mesh)
    const gl = renderer.getContext(), pixels = new Uint8Array(128 * 128 * 4)
    const coverage = (role, distance) => {
      position.set(0, 2.6, distance)
      mesh.material = materials[role].surface
      mesh.customDepthMaterial = materials[role].depth
      mesh.customDistanceMaterial = materials[role].distance
      renderer.render(scene, camera)
      if (errors.length) throw Error(errors.join('\\n'))
      gl.readPixels(0, 0, 128, 128, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      let lit = 0
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i] > 30) lit++
      return lit
    }
    const full = coverage('detail', 0), reference = pixels.slice()
    if (full < 5000) throw Error('基準画像が描画されません: ' + full)
    const checks = [[15, 'detail', 'near', 1], [18, 'detail', 'near', 1], [21, 'detail', 'near', 1],
      [78, 'near', 'far', 1], [90, 'near', 'far', 1], [102, 'near', 'far', 1]]
    for (const [distance, a, b] of checks) {
      const x = coverage(a, distance), first = pixels.slice(), y = coverage(b, distance)
      if (Math.abs((x + y) / full - 1) > 0.01) throw Error('相補性: ' + [distance, x, y, full])
      for (let i = 0; i < pixels.length; i += 4) {
        const expected = Number(reference[i] > 30)
        const actual = Number(first[i] > 30) + Number(pixels[i] > 30)
        if (actual !== expected) throw Error('画素の重複または欠落: ' + [distance, i, actual, expected])
      }
      if ((distance === 18 || distance === 90) && Math.abs(x / full - 0.5) > 0.08)
        throw Error('中間フェード: ' + [distance, x, full])
    }
    const end = coverage('far', 160), middle = coverage('far', 154)
    if (end !== 0 || middle < full * 0.35 || middle > full * 0.65) throw Error('表示終端: ' + [end, middle, full])
    renderer.shadowMap.enabled = true
    for (const [role, distance] of [['detail', 18], ['near', 18], ['far', 90]]) coverage(role, distance)
    if (errors.length) throw Error(errors.join('\\n'))
    for (const role of roles) for (const kind of ['surface', 'depth', 'distance'])
      if (!compiled.has(role + ':' + kind)) throw Error('未コンパイル: ' + role + ':' + kind)
    const source = new BoxGeometry(2, 3, 2).translate(0, 1.5, 0)
    const baked = bakeTreeBillboard([{ geometry: source }]), billboardCamera = new Vector3()
    const billboard = createTreeBillboardMaterial(baked.texture, billboardCamera, true)
    const billboardFade = createCanopyFadeMaterials(base, base, billboard, position, 90)
    mesh.geometry = baked.geometry; mesh.material = billboardFade.far.surface
    mesh.customDepthMaterial = billboardFade.far.depth; mesh.customDistanceMaterial = billboardFade.far.distance
    position.set(0, 2.6, 110)
    for (const [x, y, z] of [[0, 1.5, 8], [8, 1.5, 0], [-5, 1.5, -5], [0, 8, 0.001]]) {
      camera.position.set(x, y, z); camera.lookAt(0, 1.5, 0); billboardCamera.copy(camera.position)
      renderer.render(scene, camera)
      if (errors.length) throw Error(errors.join('\\n'))
      gl.readPixels(0, 0, 128, 128, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      let lit = 0
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i] > 30) lit++
      if (lit < 1000) throw Error('遠景板の描画欠落: ' + [x, y, z, lit])
    }
    return { ok: true, full, compiled: [...compiled], billboardViews: 4 }
  }
  try { fetch('/report', { method: 'POST', body: JSON.stringify(run()) }) }
  catch (error) { fetch('/report', { method: 'POST', body: JSON.stringify({ error: String(error) }) }) }
` }, bundle: true, format: 'iife', platform: 'browser', write: false })
const profile = await mkdtemp(join(tmpdir(), 'canopy-webgl-'))
let accept, reject
const result = new Promise((a, b) => { accept = a; reject = b })
const server = createServer((req, res) => {
  if (req.url === '/report' && req.method === 'POST') {
    let body = ''
    req.on('data', chunk => { body += chunk })
    req.on('end', () => { res.end('ok'); try { accept(JSON.parse(body)) } catch (error) { reject(error) } })
  } else if (req.url === '/app.js') {
    res.setHeader('Content-Type', 'text/javascript'); res.end(bundle.outputFiles[0].contents)
  } else { res.setHeader('Content-Type', 'text/html'); res.end('<script src="/app.js"></script>') }
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const browser = spawn(chrome, ['--headless', '--no-first-run', '--no-default-browser-check', '--enable-gpu',
  '--enable-unsafe-swiftshader', `--user-data-dir=${profile}`, `http://127.0.0.1:${server.address().port}/`],
  { stdio: 'ignore' })
const timer = setTimeout(() => reject(new Error('WebGL検証がタイムアウトしました')), 45000)
browser.on('error', reject)
try {
  const report = await result
  if (!report.ok) throw new Error(report.error)
  console.log('樹冠WebGL検証成功', report)
} finally {
  clearTimeout(timer); browser.kill(); server.close()
  await new Promise(resolve => { if (browser.exitCode !== null) resolve(); else browser.once('exit', resolve) })
  await rm(profile, { recursive: true, force: true, maxRetries: 5 })
}

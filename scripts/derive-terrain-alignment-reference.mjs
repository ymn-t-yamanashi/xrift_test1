import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from '../nihondaira-world/node_modules/esbuild/lib/main.js'

// 過去のコミットの地形を固定座標で記録する。再生成にはそのコミットが必要。
const commit = process.argv[2]
if (!commit || !/^[0-9a-f]{7,40}$/.test(commit)) throw new Error('コミットIDを指定してください')
const root = fileURLToPath(new URL('../', import.meta.url))
const bundle = await build({
  stdin: {
    contents: "export * from './terrainHeight'; export * from './routeSpatialIndex'; export * from './roadGeometry'",
    resolveDir: root + 'nihondaira-world/src',
  },
  plugins: [{
    name: 'historical-source',
    setup(builder) {
      builder.onLoad({ filter: /\/nihondaira-world\/src\/.*\.ts$/ }, args => {
        const path = args.path.slice(root.length)
        return { contents: execFileSync('git', ['show', `${commit}:${path}`],
          { cwd: root, encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 }), loader: 'ts' }
      })
    },
  }],
  bundle: true, format: 'esm', platform: 'node', write: false,
})
const d = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString('base64')}`)
const points = d.ROAD_RENDER_POINTS, index = d.createRouteSegmentIndex(points)
const original = JSON.parse(await readFile(new URL('./fixtures/terrain-relief-baseline.json', import.meta.url), 'utf8'))
const samples = original.samples.map(({ station, offset }) => ({ station, offset }))
for (const [from, to] of [[4160, 4220], [5805, 5870], [6370, 6530]]) {
  for (let station = from; station <= to; station += 5) {
    for (let offset = -110; offset <= 110; offset += 5) samples.push({ station, offset })
  }
}
const reference = samples.map(({ station, offset }) => {
  const p = d.getRoadRenderPointAtDistance(station, points)
  const x = p.x + Math.cos(p.heading) * offset, z = p.z - Math.sin(p.heading) * offset
  const height = d.getBaseTerrainHeight(x, z, points, index).height
  return [Number(x.toFixed(4)), Number(z.toFixed(4)), Number(height.toFixed(4))]
})
await writeFile(new URL('./fixtures/terrain-alignment-reference.json', import.meta.url),
  JSON.stringify({ sourceCommit: commit, originalCount: original.samples.length, samples: reference }) + '\n')

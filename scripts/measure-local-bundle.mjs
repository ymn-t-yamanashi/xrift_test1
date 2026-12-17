import fs from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'

const distDir = path.resolve('nihondaira-world/dist')

if (!fs.existsSync(distDir)) {
  throw new Error('distがありません。先にnihondaira-worldでnpm run buildを実行してください。')
}

function collectJavaScriptFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const filePath = path.join(directory, entry.name)
    if (entry.isDirectory()) return collectJavaScriptFiles(filePath)
    return filePath.endsWith('.js') ? [filePath] : []
  })
}

function measure(files) {
  return files.reduce((totals, filePath) => {
    const contents = fs.readFileSync(filePath)
    totals.bytes += contents.byteLength
    totals.gzipBytes += gzipSync(contents).byteLength
    return totals
  }, { files: files.length, bytes: 0, gzipBytes: 0 })
}

const allFiles = collectJavaScriptFiles(distDir)
const projectFiles = allFiles.filter((filePath) =>
  !/(?:__federation_shared_|\/rapier[^/]*\.js$|\/hls[^/]*\.js$)/.test(filePath),
)

if (allFiles.length === 0) throw new Error('dist内にJavaScriptファイルがありません。')

console.log('ビルド成果物のJavaScriptサイズ（ファイル別gzip合計）')
console.table({
  allJavaScript: measure(allFiles),
  excludingSharedAndLargeVendors: measure(projectFiles),
})

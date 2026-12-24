import { Box3, BufferAttribute, BufferGeometry, Float32BufferAttribute, Vector3, type Material } from 'three'

export interface StaticGeometryEntry { key: string; name: string; geometry: BufferGeometry; material: Material }

// 大区画の境界箱をまとめ、視野外の小区画の走査を省く。
export const createStaticGeometryBatches = (entries: readonly StaticGeometryEntry[], size = 480) => {
  if (!Number.isFinite(size) || size <= 0) throw new RangeError('区画幅が不正です')
  const batches = new Map<string, { key: string; bounds: Box3; entries: StaticGeometryEntry[] }>()
  const center = new Vector3()
  for (const entry of entries) {
    if (!entry.geometry.boundingBox) entry.geometry.computeBoundingBox()
    const bounds = entry.geometry.boundingBox!
    bounds.getCenter(center)
    const key = Math.floor(center.x / size) + ':' + Math.floor(center.z / size)
    let batch = batches.get(key)
    if (!batch) { batch = { key, bounds: new Box3(), entries: [] }; batches.set(key, batch) }
    batch.bounds.union(bounds); batch.entries.push(entry)
  }
  return [...batches.values()]
}

// 同じ材質・属性の固定メッシュを区画内で結合し、描画呼び出しを減らす。
export const mergeStaticGeometryEntries = (entries: readonly StaticGeometryEntry[], keepSeparate?: (entry: StaticGeometryEntry) => boolean) => {
  const sets = new Map<Material, Map<string, StaticGeometryEntry[]>>()
  const result: StaticGeometryEntry[] = []
  for (const entry of entries) {
    const geometry = entry.geometry
    if (keepSeparate?.(entry)) { result.push(entry); continue }
    // 材質グループや部分描画がある形状は、そのまま保持する。
    if (!geometry.index || geometry.groups.length || geometry.drawRange.start !== 0 || geometry.drawRange.count !== Infinity
      || Object.keys(geometry.morphAttributes).length || Object.values(geometry.attributes).some(
        attr => !(attr instanceof BufferAttribute) || !(attr.array instanceof Float32Array) || attr.normalized,
      )) {
      result.push(entry); continue
    }
    const signature = Object.entries(geometry.attributes).sort(([a], [b]) => a.localeCompare(b))
      .map(([name, attr]) => `${name}:${attr.itemSize}`).join(',')
    let bySignature = sets.get(entry.material)
    if (!bySignature) { bySignature = new Map(); sets.set(entry.material, bySignature) }
    const key = entry.name + ':' + signature
    const set = bySignature.get(key)
    if (set) set.push(entry)
    else bySignature.set(key, [entry])
  }
  for (const bySignature of sets.values()) for (const set of bySignature.values()) {
    if (set.length === 1) { result.push(set[0]); continue }
    const attributes = Object.entries(set[0].geometry.attributes)
    const values = attributes.map(() => [] as number[]), indices: number[] = []
    // 区画間で共有される元頂点は、結合後も一度だけ格納する。
    const remaps = new Map<object, Array<{ attributes: object[]; indices: Map<number, number> }>>()
    let count = 0
    for (const { geometry } of set) {
      const source = geometry.getAttribute('position')
      const index = geometry.getIndex()!
      const sourceAttributes = attributes.map(([name]) => geometry.getAttribute(name))
      let sources = remaps.get(source)
      if (!sources) { sources = []; remaps.set(source, sources) }
      let record = sources.find(item => item.attributes.every((attr, i) => attr === sourceAttributes[i]))
      if (!record) { record = { attributes: sourceAttributes, indices: new Map() }; sources.push(record) }
      const remap = record.indices
      for (let i = 0; i < index.count; i++) {
        const old = index.getX(i)
        let next = remap.get(old)
        if (next === undefined) {
          next = count++; remap.set(old, next)
          for (let a = 0; a < attributes.length; a++) {
            const attr = geometry.getAttribute(attributes[a][0])
            for (let c = 0; c < attr.itemSize; c++) values[a].push(attr.getComponent(old, c))
          }
        }
        indices.push(next)
      }
    }
    const geometry = new BufferGeometry()
    attributes.forEach(([name, attr], i) => geometry.setAttribute(name, new Float32BufferAttribute(values[i], attr.itemSize)))
    geometry.setIndex(indices); geometry.computeBoundingBox(); geometry.computeBoundingSphere()
    result.push({ ...set[0], key: 'merged-' + set[0].key, geometry })
  }
  return result
}

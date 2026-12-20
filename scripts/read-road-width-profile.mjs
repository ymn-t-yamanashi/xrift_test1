import { readFileSync } from 'node:fs'

const censusSource = readFileSync(new URL('../nihondaira-world/src/roadCensusData.ts', import.meta.url), 'utf8')
const census = JSON.parse(censusSource.match(/export const ROAD_CENSUS_SECTIONS = ([\s\S]*?) as const/)?.[1] ?? 'null')

export const readRoadWidthProfile = (source) => {
  const block = source.match(/export const ROAD_WIDTH_PROFILE = \[([\s\S]*?)\] as const/)?.[1] ?? ''
  return [...block.matchAll(/\{ fromDistanceMeters: ([\d.]+), widthMeters: ([^ }]+) \}/g)].map((match) => {
    const reference = match[2].match(/^ROAD_CENSUS_SECTIONS\[(\d+)\]\.carriagewayWidthMeters$/)
    const width = reference ? census[Number(reference[1])]?.carriagewayWidthMeters : Number(match[2])
    if (!Number.isFinite(width)) throw new Error(`車道幅員を読み取れません: ${match[2]}`)
    return { distance: Number(match[1]), width }
  })
}

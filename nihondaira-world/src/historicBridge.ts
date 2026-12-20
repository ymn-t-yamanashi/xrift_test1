export interface BridgeBox {
  position: [number, number, number]
  scale: [number, number, number]
  pitch?: number
}

export interface BridgeGround {
  stairs: [number, number]
  piers: [number, number]
}

export const BRIDGE_DECK_TOP = 5.49
export const BRIDGE_STAIR_START = 5.6
export const BRIDGE_STAIR_COUNT = 28
export const BRIDGE_STAIR_TREAD = 0.3
export const BRIDGE_STAIR_END = BRIDGE_STAIR_START + BRIDGE_STAIR_COUNT * BRIDGE_STAIR_TREAD

/** 2018年の旧歩道橋を概形で表現する。寸法は現地測量値ではない。 */
export const createHistoricBridgeParts = (ground: BridgeGround) => {
  const steel: BridgeBox[] = []
  const deck: BridgeBox[] = []
  const concrete: BridgeBox[] = []
  const box = (group: BridgeBox[], position: BridgeBox['position'], scale: BridgeBox['scale']) => {
    group.push({ position, scale })
  }
  const slope = (x: number, z1: number, y1: number, z2: number, y2: number, width: number, height: number) => {
    if (z2 < z1) return slope(x, z2, y2, z1, y1, width, height)
    steel.push({
      position: [x, (y1 + y2) / 2, (z1 + z2) / 2],
      scale: [width, height, Math.hypot(z2 - z1, y2 - y1)],
      pitch: -Math.atan2(y2 - y1, z2 - z1),
    })
  }

  // 通路床、桁、横桁と滑り止め。
  box(deck, [0, BRIDGE_DECK_TOP - 0.06, 0], [1.9, 0.12, 11.2])
  for (const x of [-0.74, 0.74]) box(steel, [x, 5.25, 0], [0.16, 0.26, 11.2])
  for (let index = 0; index <= 8; index += 1) {
    box(steel, [0, 5.23, -5.4 + index * 1.35], [1.65, 0.14, 0.12])
  }
  for (let index = 0; index < 37; index += 1) {
    box(steel, [0, BRIDGE_DECK_TOP + 0.006, -5.4 + index * 0.3], [1.72, 0.012, 0.025])
  }

  // 通路の開いた手すりと幅木。
  for (const x of [-0.86, 0.86]) {
    box(steel, [x, BRIDGE_DECK_TOP + 0.06, 0], [0.045, 0.12, 11.2])
    for (const height of [0.5, 1.02]) {
      box(steel, [x, BRIDGE_DECK_TOP + height, 0], [0.055, 0.055, 11.2])
    }
    for (let index = 0; index <= 10; index += 1) {
      box(steel, [x, BRIDGE_DECK_TOP + 0.51, -5.6 + index * 1.12], [0.06, 1.02, 0.06])
    }
  }

  for (const [sideIndex, side] of [-1, 1].entries()) {
    const pierGround = ground.piers[sideIndex]
    const footingTop = pierGround + 0.15
    box(concrete, [0, pierGround - 0.1, side * 5.2], [1.05, 0.5, 1.05])
    const pierHeight = Math.max(0.05, 5.12 - footingTop)
    box(concrete, [0, footingTop + pierHeight / 2, side * 5.2], [0.5, pierHeight, 0.5])
    box(concrete, [0, 5.12, side * 5.2], [1.85, 0.22, 0.65])

    const stairBase = ground.stairs[sideIndex] + 0.08
    const rise = (BRIDGE_DECK_TOP - stairBase) / BRIDGE_STAIR_COUNT
    for (let index = 0; index < BRIDGE_STAIR_COUNT; index += 1) {
      const z = side * (BRIDGE_STAIR_START + (index + 0.5) * BRIDGE_STAIR_TREAD)
      const top = BRIDGE_DECK_TOP - (index + 1) * rise
      box(deck, [0, top - 0.04, z], [1.7, 0.08, BRIDGE_STAIR_TREAD + 0.015])
      box(steel, [0, top + 0.006, z + side * 0.12], [1.65, 0.012, 0.035])
      box(steel, [0, top - rise / 2, z + side * 0.14], [1.65, Math.max(0.02, rise), 0.025])
    }
    const endZ = side * BRIDGE_STAIR_END
    for (const x of [-0.72, 0.72]) {
      slope(x, side * BRIDGE_STAIR_START, BRIDGE_DECK_TOP - 0.26, endZ, stairBase - 0.12, 0.14, 0.22)
    }
    for (const x of [-0.86, 0.86]) {
      for (const height of [0.5, 1.02]) {
        slope(x, side * BRIDGE_STAIR_START, BRIDGE_DECK_TOP + height, endZ, stairBase + height, 0.055, 0.055)
      }
      for (let index = 4; index <= BRIDGE_STAIR_COUNT; index += 4) {
        const z = side * (BRIDGE_STAIR_START + index * BRIDGE_STAIR_TREAD)
        const top = BRIDGE_DECK_TOP - index * rise
        box(steel, [x, top + 0.51, z], [0.06, 1.02, 0.06])
      }
    }
  }
  return { steel, deck, concrete }
}

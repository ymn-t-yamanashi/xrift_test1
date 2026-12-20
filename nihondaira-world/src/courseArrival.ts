export interface CourseArrivalState {
  inZone: boolean
  visible: boolean
}

export const INITIAL_COURSE_ARRIVAL: CourseArrivalState = { inZone: false, visible: false }

type Position = { x: number; y: number; z: number }

// 終点付近で案内を表示する。境界付近の位置揺れで再表示しないよう退出範囲を広げる。
export const getCourseArrivalState = (
  previous: CourseArrivalState, player: Position, end: Position,
): CourseArrivalState => {
  if (![player.x, player.y, player.z, end.x, end.y, end.z].every(Number.isFinite)) return previous
  const horizontal = Math.hypot(player.x - end.x, player.z - end.z)
  const vertical = Math.abs(player.y - end.y)
  const inZone = previous.inZone ? horizontal <= 12 && vertical <= 6 : horizontal <= 8 && vertical <= 4
  if (inZone === previous.inZone) return previous
  return { inZone, visible: inZone || previous.visible }
}

export const dismissCourseArrival = (previous: CourseArrivalState): CourseArrivalState =>
  previous.visible ? { ...previous, visible: false } : previous

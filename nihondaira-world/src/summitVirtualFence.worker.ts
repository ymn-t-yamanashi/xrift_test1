import { getSummitVirtualFencePath, type SummitVirtualFencePoint } from './summitVirtualFence'
import type { RoadPoint } from './route'

type Request = { sides: number[]; points: RoadPoint[] }
type Response = { paths: Array<[number, SummitVirtualFencePoint[]]> }
type WorkerScope = {
  onmessage: ((event: MessageEvent<Request>) => void) | null
  postMessage: (message: Response) => void
}

const scope = globalThis as unknown as WorkerScope
scope.onmessage = ({ data }) => {
  const paths = data.sides.map(side => [side, getSummitVirtualFencePath(data.points, side)] as [number, SummitVirtualFencePoint[]])
  scope.postMessage({ paths })
}

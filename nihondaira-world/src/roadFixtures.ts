// 一般道路向けC種・B種の土中用に見られる4mピッチを仮置き。現地の防護柵形式・支柱間隔は未照合。
export const GUARDRAIL_POST_SPACING_METERS = 4

export const getGuardrailPostDistances = (routeLengthMeters: number) => {
  if (!Number.isFinite(routeLengthMeters) || routeLengthMeters <= 0) {
    throw new RangeError('ガードレールの対象区間長は正の有限値が必要です')
  }

  const distances: number[] = []
  for (let distanceMeters = GUARDRAIL_POST_SPACING_METERS; distanceMeters < routeLengthMeters; distanceMeters += GUARDRAIL_POST_SPACING_METERS) {
    distances.push(distanceMeters)
  }
  return distances
}

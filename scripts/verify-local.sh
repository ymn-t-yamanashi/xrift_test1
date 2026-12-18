#!/usr/bin/env bash

set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
world_dir="${repo_root}/nihondaira-world"
log_file="$(mktemp -t xrift-local-verify.XXXXXX)"
module_file="$(mktemp -t xrift-local-module.XXXXXX)"
dev_pid=""

cleanup() {
  if [ -n "${dev_pid}" ]; then
    kill "${dev_pid}" 2>/dev/null || true
  fi
  rm -f "${log_file}" "${module_file}"
}

trap cleanup EXIT INT TERM

cd "${world_dir}"
npm run typecheck
npm run build
npx --yes @xrift/cli@0.27.0 check

node --input-type=module -e '
import fs from "node:fs";
const routeSource = fs.readFileSync("src/route.ts", "utf8");
const constantsSource = fs.readFileSync("src/constants.ts", "utf8");
const anchorBlock = routeSource.match(/export const ROUTE_POINTS[\s\S]*?= \[(.*?)\] as const/s)?.[1] ?? "";
const centerlineBlock = routeSource.match(/export const ROAD_CENTERLINE_POINTS[\s\S]*?= \[(.*?)\] as const/s)?.[1] ?? "";
const distances = [...anchorBlock.matchAll(/distanceMeters: (\d+)/g)].map((match) => Number(match[1]));
const anchors = [...anchorBlock.matchAll(/\{ distanceMeters: (\d+), latitude: [^,]+, longitude: [^,]+, x: ([^,]+), y: ([^,]+), z: ([^,]+),/g)].map((match) => ({
  distance: Number(match[1]),
  x: Number(match[2]),
  y: Number(match[3]),
  z: Number(match[4]),
}));
const steps = distances.slice(1).map((value, index) => value - distances[index]);
const centerline = [...centerlineBlock.matchAll(/\{ distanceMeters: (\d+), x: ([^,]+), y: ([^,]+), z: ([^}]+) \}/g)].map((match) => ({
  distance: Number(match[1]),
  x: Number(match[2]),
  y: Number(match[3]),
  z: Number(match[4]),
}));
const centerlineSteps = centerline.slice(1).map((point, index) => point.distance - centerline[index].distance);
const centerlineLength = centerline.slice(1).reduce((total, point, index) => {
  const previous = centerline[index];
  return total + Math.hypot(point.x - previous.x, point.y - previous.y, point.z - previous.z);
}, 0);
if (distances.length !== 24 || distances[0] !== 0 || distances.at(-1) !== 2300 || steps.some((step) => step !== 100)) {
  throw new Error("実寸ルートの100m間隔が不正です");
}
if (centerline.length !== 116 || centerline[0]?.distance !== 0 || centerline.at(-1)?.distance !== 2300 || centerlineSteps.some((step) => step !== 20) || Math.abs(centerlineLength - 2300) > 10) {
  throw new Error(`道路中心線の実長が不正です: ${centerlineLength.toFixed(2)}m`);
}
if (anchors.some((anchor, index) => {
  const centerlinePoint = centerline[index * 5];
  return !centerlinePoint || Math.hypot(anchor.x - centerlinePoint.x, anchor.y - centerlinePoint.y, anchor.z - centerlinePoint.z) > 0.05;
})) {
  throw new Error("100mキロポスト用アンカーと道路中心線が一致していません");
}
if (!fs.readFileSync("src/constants.ts", "utf8").includes("worldUnitsPerMeter: 1")) {
  throw new Error("1ワールド単位=1mの設定がありません");
}
if (!constantsSource.includes("roadWidth: 9.2")) {
  throw new Error("Issue #18の道幅2倍（9.2m）が反映されていません");
}
const worldSource = fs.readFileSync("src/World.tsx", "utf8");
if (/Vehicle|Seat|ParkwayVehicle/.test(worldSource)) {
  throw new Error("徒歩化後の車両コードが残っています");
}
if (!worldSource.includes("<SpawnPoint yaw={180} />")) {
  throw new Error("静岡側の開始視線が不正です");
}
if (!worldSource.includes("<Skybox radius={3500} />")) {
  throw new Error("空の表示範囲が不正です");
}
const uvAttribute = "setAttribute(" + String.fromCharCode(39) + "uv";
if (!worldSource.includes(uvAttribute)) {
  throw new Error("道路メッシュのテクスチャUVがありません");
}
if (!worldSource.includes("map={roadTexture}") || !worldSource.includes("map={barkTexture}") || !worldSource.includes("map={foliageTexture}")) {
  throw new Error("道路・木のテクスチャ接続がありません");
}
if (!worldSource.includes("<CurveWarningSigns points={ROAD_CENTERLINE_POINTS} />") || !worldSource.includes("<UtilityPoles points={ROAD_CENTERLINE_POINTS} />") || !worldSource.includes("const Shrub")) {
  throw new Error("実景レビューの下草・視線誘導標がありません");
}
if (!worldSource.includes("const Guardrails") || !worldSource.includes("<CuboidCollider") || !worldSource.includes("<RigidBody type=\"fixed\" colliders={false}>") || !worldSource.includes("const sides = [-1, 1] as const")) {
  throw new Error("両側ガードレールの歩行防止コライダーがありません");
}
if (/StartGate|RouteSign|GuidanceBoard|FinishMarker/.test(worldSource)) {
  throw new Error("現地にない開始ゲートまたは案内看板が残っています");
}
if (!worldSource.includes("nearestDistance - WORLD_CONFIG.roadWidth / 2") || !worldSource.includes("nearestHeight - 0.08 - falloff + rolling")) {
  throw new Error("道路脇地形と路面の段差調整がありません");
}
const minimapSource = fs.readFileSync("src/components/RouteMinimap.tsx", "utf8");
if (!minimapSource.includes("const getRouteDistance") || !minimapSource.includes("distanceMeters") || !minimapSource.includes("Math.round(distanceMeters / 100) * 100")) {
  throw new Error("ミニマップの100m単位の起点距離計算がありません");
}
if (!minimapSource.includes("aria-label=\"現在位置とキロポスト\"") || !minimapSource.includes("通称位置は模式図からの推定") || !minimapSource.includes("通称未確認")) {
  throw new Error("ミニマップ下の通称・距離表示または暫定表示の説明がありません");
}
for (const nickname of ["アンデス直線", "S字", "小おでん", "おでん屋コーナー", "Z2コーナー", "ヘアピン", "２輪スリップ", "料金所跡最終コーナー"]) {
  if (!minimapSource.includes(nickname)) throw new Error(`通称表示がありません: ${nickname}`);
}
console.log(`ルート・導線・質感不変条件確認: アンカー24点 / 100m間隔 / 中心線116点 / 20m間隔 / 実長${centerlineLength.toFixed(1)}m / 1mスケール / 道幅9.2m / ミニマップ通称・距離 / 徒歩導線 / 架空看板なし / 道路脇歩行段差 / 道路・木テクスチャ / 下草・誘導標・電柱 / 車両コードなし`);
'

npm run dev:vr -- --host 127.0.0.1 >"${log_file}" 2>&1 &
dev_pid=$!

for attempt in 1 2 3 4 5 6 7 8 9 10; do
  if curl -ksSf https://127.0.0.1:5173/ >/dev/null 2>&1 \
    && curl -ksSf https://127.0.0.1:5173/src/World.tsx -o "${module_file}" 2>/dev/null \
    && rg -q 'AmbientSound' "${module_file}"; then
    echo "ローカル検証完了: typecheck/build/security/HTTPS疎通"
    exit 0
  fi

  if ! kill -0 "${dev_pid}" 2>/dev/null; then
    cat "${log_file}"
    exit 1
  fi
  sleep 1
done

cat "${log_file}"
exit 1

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
python3 "${repo_root}/scripts/verify-shizuoka-city-facilities.py"
node "${repo_root}/scripts/verify-observed-intersection.mjs"
node "${repo_root}/scripts/verify-road-sign-appearance.mjs"
node "${repo_root}/scripts/verify-curve-warning-appearance.mjs"
node "${repo_root}/scripts/verify-warning-sign-plates.mjs"
node "${repo_root}/scripts/verify-speed-sign-assembly.mjs"
node "${repo_root}/scripts/verify-pavement-number-surface.mjs"
node "${repo_root}/scripts/verify-summit-parking.mjs"
node "${repo_root}/scripts/verify-summit-terrain-collision.mjs"
node "${repo_root}/scripts/verify-summit-parking-simplification.mjs"
node "${repo_root}/scripts/verify-course-collision.mjs"
node "${repo_root}/scripts/verify-roadside-parking.mjs"
node "${repo_root}/scripts/verify-roadside-pullout.mjs"
node "${repo_root}/scripts/verify-road-verge.mjs"
node "${repo_root}/scripts/verify-roadside-pavement.mjs"
node "${repo_root}/scripts/verify-bus-stops.mjs"
node "${repo_root}/scripts/verify-world-physics-config.mjs"
node "${repo_root}/scripts/verify-shizuoka-grid-profile.mjs"
node "${repo_root}/scripts/verify-terrain-slope-tint.mjs"
node "${repo_root}/scripts/verify-historic-bridge.mjs"
node "${repo_root}/scripts/verify-museum-sign.mjs"
node "${repo_root}/scripts/verify-historic-toll-markers.mjs"
node "${repo_root}/scripts/verify-weathered-guardrail.mjs"
node "${repo_root}/scripts/verify-guardrail-surface.mjs"
node "${repo_root}/scripts/verify-guardrail-edge-normals.mjs"
node "${repo_root}/scripts/verify-guardrail-lod.mjs"
node "${repo_root}/scripts/verify-guardrail-mounts.mjs"
node "${repo_root}/scripts/verify-guardrail-laps.mjs"
node "${repo_root}/scripts/verify-guardrail-sampling.mjs"
node "${repo_root}/scripts/verify-guardrail-wall-clearance.mjs"
node "${repo_root}/scripts/verify-rail-delineators.mjs"
node "${repo_root}/scripts/verify-theatron-junction.mjs"
node "${repo_root}/scripts/verify-performing-arts-sign.mjs"
node "${repo_root}/scripts/verify-spatial-rendering.mjs"
node "${repo_root}/scripts/verify-sun-shadow-cache.mjs"
node "${repo_root}/scripts/verify-gpu-frame-timer.mjs"
node "${repo_root}/scripts/verify-render-assessment.mjs"
node "${repo_root}/scripts/verify-scenery-raycast.mjs"
node "${repo_root}/scripts/verify-static-lod-transforms.mjs"
node "${repo_root}/scripts/verify-terrain-visibility.mjs"
node "${repo_root}/scripts/verify-terrain-simplification.mjs"
node "${repo_root}/scripts/verify-terrain-lod-world.mjs"
node "${repo_root}/scripts/verify-mobile-graphics.mjs"
node "${repo_root}/scripts/verify-terrain-budget.mjs"
node "${repo_root}/scripts/verify-route-frame.mjs"
node "${repo_root}/scripts/verify-static-mesh-group.mjs"
node "${repo_root}/scripts/verify-static-geometry-batches.mjs"
node "${repo_root}/scripts/verify-frame-trace.mjs"
node "${repo_root}/scripts/verify-benchmark-route-motion.mjs"
node "${repo_root}/scripts/verify-frame-samples.mjs"
node "${repo_root}/scripts/verify-route-index-cache.mjs"
node "${repo_root}/scripts/verify-vegetation-spatial-index.mjs"
node "${repo_root}/scripts/verify-ambient-audio.mjs"
node "${repo_root}/scripts/verify-hillside-ground.mjs"
node "${repo_root}/scripts/verify-hillside-backfill.mjs"
node "${repo_root}/scripts/verify-road-mesh-sampling.mjs"
node "${repo_root}/scripts/verify-white-centerline.mjs"
node "${repo_root}/scripts/verify-observed-orange-centerline.mjs"
node "${repo_root}/scripts/verify-observed-road-edges.mjs"
node "${repo_root}/scripts/verify-road-alignment-smoothness.mjs"
node "${repo_root}/scripts/verify-wall-vines.mjs"
npx --yes @xrift/cli@0.27.0 check

node --input-type=module -e '
import fs from "node:fs";
import { readRoadWidthProfile } from "../scripts/read-road-width-profile.mjs";
const routeSource = fs.readFileSync("src/route.ts", "utf8");
const constantsSource = fs.readFileSync("src/constants.ts", "utf8");
const roadGeometrySource = fs.readFileSync("src/roadGeometry.ts", "utf8");
const roadFixturesSource = fs.readFileSync("src/roadFixtures.ts", "utf8");
const retainingWallSource = fs.readFileSync("src/retainingWallGeometry.ts", "utf8");
const roadSamplingSource = fs.readFileSync("src/roadMeshSampling.ts", "utf8");
const whiteCenterLineSource = fs.readFileSync("src/whiteCenterLineGeometry.ts", "utf8");
const foliageTextureSource = fs.readFileSync("src/textures.ts", "utf8");
const terrainHeightSource = fs.readFileSync("src/terrainHeight.ts", "utf8");
const anchorBlock = routeSource.match(/export const ROUTE_POINTS[\s\S]*?= \[(.*?)\] as const/s)?.[1] ?? "";
const centerlineBlock = routeSource.match(/export const ROAD_CENTERLINE_POINTS[\s\S]*?= \[(.*?)\] as const/s)?.[1] ?? "";
const routeLength = Number(routeSource.match(/export const ROUTE_LENGTH_METERS = ([\d.]+)/)?.[1]);
const courseStartDistance = Number(routeSource.match(/export const COURSE_START_DISTANCE_METERS = ([\d.]+)/)?.[1]);
const spawnDistance = Number(routeSource.match(/export const SPAWN_DISTANCE_METERS = COURSE_START_DISTANCE_METERS \+ ([\d.]+)/)?.[1]) + courseStartDistance;
const startCoordinateMatch = routeSource.match(/export const COURSE_START_COORDINATES = \{\s*latitude: ([\d.]+),\s*longitude: ([\d.]+),\s*\} as const/);
const courseStartCoordinate = { latitude: Number(startCoordinateMatch?.[1]), longitude: Number(startCoordinateMatch?.[2]) };
const forestSpacing = Number(constantsSource.match(/forestSpacingMeters: ([\d.]+)/)?.[1]);
const shrubSpacing = Number(constantsSource.match(/shrubSpacingMeters: ([\d.]+)/)?.[1]);
const widthProfile = readRoadWidthProfile(constantsSource);
const shoulderWidthPerSide = Number(constantsSource.match(/export const ROAD_SHOULDER_WIDTH_PER_SIDE_METERS = ([\d.]+)/)?.[1]);
const worldConfig = JSON.parse(fs.readFileSync("xrift.json", "utf8"));
const tunnelBlock = routeSource.match(/export const TUNNEL = \{([\s\S]*?)\} as const/)?.[1] ?? "";
const tunnelFrom = Number(tunnelBlock.match(/fromMeters: ([\d.]+)/)?.[1]);
const tunnelTo = Number(tunnelBlock.match(/toMeters: ([\d.]+)/)?.[1]);
const tunnelCenter = Number(tunnelBlock.match(/centerMeters: ([\d.]+)/)?.[1]);
const tunnelOfficialLength = Number(tunnelBlock.match(/officialLengthMeters: ([\d.]+)/)?.[1]);
const anchors = [...anchorBlock.matchAll(/\{ distanceMeters: ([\d.]+), latitude: ([^,]+), longitude: ([^,]+), x: ([^,]+), y: ([^,]+), z: ([\d.-]+) \}/g)].map((match) => ({
  distance: Number(match[1]),
  latitude: Number(match[2]),
  longitude: Number(match[3]),
  x: Number(match[4]),
  y: Number(match[5]),
  z: Number(match[6]),
}));
const centerline = [...centerlineBlock.matchAll(/\{ distanceMeters: ([\d.]+), x: ([^,]+), y: ([^,]+), z: ([^}]+) \}/g)].map((match) => ({
  distance: Number(match[1]),
  x: Number(match[2]),
  y: Number(match[3]),
  z: Number(match[4]),
}));
const centerlineSteps = centerline.slice(1).map((point, index) => point.distance - centerline[index].distance);
const horizontalLength = centerline.slice(1).reduce((total, point, index) => {
  const previous = centerline[index];
  return total + Math.hypot(point.x - previous.x, point.z - previous.z);
}, 0);
const earthRadiusMeters = 6371008.8;
const latitudeScale = Math.PI / 180 * earthRadiusMeters;
const longitudeScale = latitudeScale * Math.cos(courseStartCoordinate.latitude * Math.PI / 180);
const toLocalStartMeters = (point) => ({
  x: (point.longitude - courseStartCoordinate.longitude) * longitudeScale,
  y: (point.latitude - courseStartCoordinate.latitude) * latitudeScale,
});
let nearestStartProjection = { distance: Number.POSITIVE_INFINITY, routeDistance: Number.NaN };
for (let index = 1; index < anchors.length; index += 1) {
  const previous = anchors[index - 1];
  const current = anchors[index];
  const startPoint = toLocalStartMeters(previous);
  const endPoint = toLocalStartMeters(current);
  const segmentX = endPoint.x - startPoint.x;
  const segmentY = endPoint.y - startPoint.y;
  const lengthSquared = segmentX * segmentX + segmentY * segmentY;
  const fraction = Math.max(0, Math.min(1, -(startPoint.x * segmentX + startPoint.y * segmentY) / lengthSquared));
  const offsetX = startPoint.x + segmentX * fraction;
  const offsetY = startPoint.y + segmentY * fraction;
  const distance = Math.hypot(offsetX, offsetY);
  if (distance < nearestStartProjection.distance) {
    nearestStartProjection = {
      distance,
      routeDistance: previous.distance + (current.distance - previous.distance) * fraction,
    };
  }
}
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const expectedRegularAnchors = Array.from({ length: Math.floor(routeLength / 100) + 1 }, (_, index) => index * 100);
const regularAnchorDistances = anchors.filter((point) => point.distance < routeLength);
assert(Number.isFinite(routeLength), "暫定ルート全長が見つかりません");
assert(Number.isFinite(courseStartDistance) && Number.isFinite(spawnDistance) && Number.isFinite(courseStartCoordinate.latitude) && Number.isFinite(courseStartCoordinate.longitude),
  "Issue #28の開始地点設定が見つかりません");
assert(Math.abs(courseStartCoordinate.latitude - 34.9686995) < 0.0000001 && Math.abs(courseStartCoordinate.longitude - 138.4480653) < 0.0000001,
  "コース開始地点のStreet View座標がIssue #28と一致しません");
assert(nearestStartProjection.distance <= 3 && Math.abs(nearestStartProjection.routeDistance - courseStartDistance) < 0.02,
  `コース開始地点が指定座標に一致しません: 道路中心線との距離${nearestStartProjection.distance.toFixed(2)}m / 投影距離${nearestStartProjection.routeDistance.toFixed(3)}m / 設定距離${courseStartDistance}m`);
assert(Number.isFinite(tunnelFrom) && Number.isFinite(tunnelTo) && Math.abs(tunnelTo - tunnelFrom - tunnelOfficialLength) < 0.001 && tunnelOfficialLength === 75,
  `日本平隧道の公式延長75mが反映されていません: ${tunnelFrom}〜${tunnelTo}m`);
assert(Number.isFinite(tunnelCenter) && Math.abs((tunnelFrom + tunnelTo) / 2 - tunnelCenter) < 0.001,
  `日本平隧道の中心距離と両端が一致しません: ${tunnelFrom}〜${tunnelTo}m / 中心${tunnelCenter}m`);
assert(anchors.length === expectedRegularAnchors.length + 1 && anchors.at(-1)?.distance === routeLength,
  `距離アンカー数または終点が不正です: ${anchors.length}点`);
assert(regularAnchorDistances.length === expectedRegularAnchors.length && regularAnchorDistances.every((point, index) => point.distance === expectedRegularAnchors[index]),
  "距離アンカーが100m間隔ではありません");
if (anchors[0]?.distance !== 0 || anchors.at(-1)?.distance !== routeLength) {
  throw new Error("実寸ルートの100m間隔が不正です");
}
if (centerline.length < 600 || centerline[0]?.distance !== 0 || centerline.at(-1)?.distance !== routeLength || centerlineSteps.some((step) => step <= 0 || step > 10.001) || Math.abs(horizontalLength - routeLength) > 8) {
  throw new Error(`道路中心線の実長または間隔が不正です: ${horizontalLength.toFixed(2)}m`);
}
if (anchors.some((anchor) => {
  const centerlinePoint = centerline.find((point) => Math.abs(point.distance - anchor.distance) < 0.001);
  return !centerlinePoint || Math.hypot(anchor.x - centerlinePoint.x, anchor.y - centerlinePoint.y, anchor.z - centerlinePoint.z) > 0.05;
})) {
  throw new Error("距離アンカーと道路中心線が一致していません");
}
if (!fs.readFileSync("src/constants.ts", "utf8").includes("worldUnitsPerMeter: 1")) {
  throw new Error("1ワールド単位=1mの設定がありません");
}
const worldSource = ["src/World.tsx", "src/guardrailGeometry.ts", "src/roadMesh.ts", "src/terrainGeometry.ts"].map((file) => fs.readFileSync(file, "utf8")).join("\n");
const minimapSource = fs.readFileSync("src/components/RouteMinimap.tsx", "utf8");
if (widthProfile.length !== 2 || widthProfile[0].distance !== 0 || widthProfile[0].width !== 6
  || widthProfile[1].distance !== 5719.113 || widthProfile[1].width !== 7
  || shoulderWidthPerSide !== 0.5
  || !constantsSource.includes("export const getRoadWidthAtDistance")
  || !constantsSource.includes("export const getRoadSurfaceWidthAtDistance")
  || !worldSource.includes("const halfWidth = getRoadSurfaceWidthAtDistance(point.distanceMeters) / 2")
  || !roadGeometrySource.includes("ROAD_WIDTH_PROFILE.slice(1)")
  || !worldSource.includes("getRoadSurfaceWidthAtDistance(point.distanceMeters)")) {
  throw new Error("道路交通センサスを反映した6m/7mの車道と片側0.5mの路肩設定がありません");
}
if (/Vehicle|Seat|ParkwayVehicle/.test(worldSource)) {
  throw new Error("徒歩化後の車両コードが残っています");
}
if (Math.abs(courseStartDistance - 2283.018) > 0.001 || Math.abs(spawnDistance - 2288.018) > 0.001 || Math.abs(spawnDistance - courseStartDistance - 5) > 0.001 || !worldSource.includes("getRouteFrame(ROAD_RENDER_POINTS, SPAWN_DISTANCE_METERS)") || !worldSource.includes("spawnFrame.point.y + SPAWN_CLEARANCE_METERS") || !worldSource.includes("<SpawnPoint yaw={yaw} />") || !worldSource.includes("useAfterPhysicsStep")) {
  throw new Error("静岡側の道路上の開始位置が不正です");
}
const skySource = fs.readFileSync("src/components/Skybox/index.tsx", "utf8");
const skyRadius = Number(worldSource.match(/<Skybox radius=\{([\d.]+)\} \/>/)?.[1]);
if (!Number.isFinite(skyRadius)
  || skyRadius <= 0 || !(worldConfig.world.camera.far > 0)
  || worldSource.indexOf("<Skybox") > worldSource.indexOf("<group ref={worldRootRef}")
  || !skySource.includes("onBeforeRender=")
  || !skySource.includes("placeSkyboxForCamera(meshRef.current, camera, radius, cameraPosition)")
  || !skySource.includes("map: texture")
  || !skySource.includes("renderOrder={-1000}")
  || !skySource.includes("depthTest: false")) {
  throw new Error("カメラ追従の空グラデーションまたは描画範囲が不正です");
}
const uvAttribute = "setAttribute(" + String.fromCharCode(39) + "uv";
if (!worldSource.includes(uvAttribute)) {
  throw new Error("道路メッシュのテクスチャUVがありません");
}
if (!worldSource.includes("map: roadTexture") || !worldSource.includes("map: barkTexture") || !worldSource.includes("map: shrubSurface") || !worldSource.includes("map: needleTexture") || !worldSource.includes("createRoadsideShrubGeometry")) {
  throw new Error("道路・木のテクスチャ接続がありません");
}
const vegetationChecks = [
  ["curve warning signs", worldSource.includes("<CurveWarningSigns points={ROAD_RENDER_POINTS} />")],
  ["utility poles", worldSource.includes("<UtilityPoles points={ROAD_RENDER_POINTS} />")],
  ["forest component", worldSource.includes("const Forest")],
  ["roadside tree rows", worldSource.includes("const lateral = (row === 0 ? 8 : 16) + variation(point.distanceMeters, side, row, 2) * (row === 0 ? 4 : 8)")],
  ["near tree scale", worldSource.includes("1.6 + variation(point.distanceMeters, side, row, 3) * 0.9")],
  ["far tree scale", worldSource.includes("2.1 + variation(point.distanceMeters, side, row, 3) * 1.2")],
  ["procedural forest geometry", worldSource.includes("createConiferCanopyGeometry") && worldSource.includes("createMediumBroadleafCanopyGeometry") && worldSource.includes("createTreeWoodGeometry")],
  ["separate conifer needle texture", foliageTextureSource.includes("export const createNeedleTexture") && worldSource.includes("map: needleTexture") && worldSource.includes("needleMaterial")],
  ["leaf-shaped broadleaf texture", foliageTextureSource.includes("export const createFoliageTexture") && foliageTextureSource.includes("0.9 + sample(index + 203) * 1.8") && foliageTextureSource.includes("fillWrappedEllipse")],
  ["colored canopy instances", worldSource.includes("mesh.setColorAt(index, color)") && worldSource.includes("matrix: coniferCanopy, color: canopyColor") && worldSource.includes("matrix: broadleafCanopy, color: canopyColor")],
  ["tree and shrub instances", ["coniferTrunks", "broadleafTrunks", "coniferCanopies", "broadleafCanopies"].every((name) => worldSource.includes(`<CanopyInstances instances={treeInstances.${name}}`))
    && worldSource.includes("farGeometry={distantTrunkGeometry}") && worldSource.includes("farGeometry={distantBroadleafWoodGeometry}")
    && worldSource.includes("<CanopyInstances instances={shrubInstances}") && worldSource.includes("farGeometry={distantShrubGeometry}")],
  ["vegetation spacing", forestSpacing === 8 && shrubSpacing === 40 && worldSource.includes("WORLD_CONFIG.forestSpacingMeters") && worldSource.includes("WORLD_CONFIG.shrubSpacingMeters")],
  ["tree species variation", worldSource.includes("species: mapped === ") && worldSource.includes("variation(point.distanceMeters, side, row, 4)")],
  ["hemisphere lighting", worldSource.includes("<hemisphereLight args={[" + String.fromCharCode(39) + "#d8e5eb" + String.fromCharCode(39) + ", " + String.fromCharCode(39) + "#5d5945" + String.fromCharCode(39) + ", 0.55]} />")],
];
const failedVegetationChecks = vegetationChecks.filter(([, passed]) => !passed).map(([name]) => name);
if (failedVegetationChecks.length > 0) {
  throw new Error(`実景レビューの植生・視線誘導標チェックに失敗しました: ${failedVegetationChecks.join(", ")}`);
}
if (!worldSource.includes("createRoadsideGrass(points, routeSegmentIndex")
  || !worldSource.includes("<UnderstoryInstances instances={roadsideGrassInstances}")) {
  throw new Error("道路脇の草の配置または距離切替がありません");
}
const nearestRoadsideCanopy = 8 - 1.05 * 2.5;
const outerGuardrailEdge = (7 + shoulderWidthPerSide * 2) / 2 + 0.35 + 0.0023;
if (nearestRoadsideCanopy <= outerGuardrailEdge) {
  throw new Error("道路側の樹冠がガードレール内へ入り込む可能性があります");
}
const observedFixtureChecks = [
  ["3.2km fixture", roadFixturesSource.includes("export const OBSERVED_CURVE_FIXTURE")],
  ["observed open drainage channel", roadFixturesSource.includes("export const OBSERVED_DRAINAGE_CHANNEL") && roadFixturesSource.includes("widthMeters: 0.3") && roadFixturesSource.includes("depthMeters: 0.12") && worldSource.includes("appendTerrainShoulderSurface(points, routeSegmentIndex") && worldSource.includes("createDrainageGeometry(vertices, channelIndices, channelUvs)")],
  ["chevron positions", roadFixturesSource.includes("chevronBoardDistancesMeters: [3172, 3188, 3204, 3220, 3236]")],
  ["3.3km and 4.7km caution sign fixtures", roadFixturesSource.includes("export const OBSERVED_ROADSIDE_CAUTION_SIGNS") && roadFixturesSource.includes("distanceMeters: 4700") && roadFixturesSource.includes("export const OBSERVED_ROADSIDE_TRAFFIC_SIGN_GROUP")],
  ["4.4km speed limit sign and 6.1km double-bend sign", roadFixturesSource.includes("export const OBSERVED_ROADSIDE_SPEED_LIMIT_SIGNS") && roadFixturesSource.includes("distanceMeters: 4400") && roadFixturesSource.includes("export const OBSERVED_ROADSIDE_DOUBLE_BEND_WARNING_SIGN") && roadFixturesSource.includes("distanceMeters: 6100")],
  ["3.3km sign station", roadFixturesSource.includes("distanceMeters: 3310")],
  ["observed sign text", roadFixturesSource.includes(`text: [${String.fromCharCode(39)}急カーブ${String.fromCharCode(39)}, ${String.fromCharCode(39)}速度落とそう${String.fromCharCode(39)}]`)],
  ["2km through 6.3km pavement number fixtures", roadFixturesSource.includes("export const OBSERVED_PAVEMENT_NUMBER_MARKINGS") && roadFixturesSource.includes("distanceMeters: 3000") && roadFixturesSource.includes("distanceMeters: 3524.8,\n    side: -1") && roadFixturesSource.includes("distanceMeters: 4050,") && roadFixturesSource.includes("distanceMeters: 4407.6,") && roadFixturesSource.includes("distanceMeters: 6300,") && roadFixturesSource.includes(`text: ${String.fromCharCode(39)}50${String.fromCharCode(39)}`) && roadFixturesSource.includes(`text: ${String.fromCharCode(39)}40${String.fromCharCode(39)}`)],
  ["3.5km pavement stripe fixture", roadFixturesSource.includes("export const OBSERVED_PAVEMENT_DIAGONAL_STRIPES") && roadFixturesSource.includes("count: 3") && roadFixturesSource.includes("spacingMeters: 6") && worldSource.includes("createPavementDiagonalStripeGeometry")],
  ["3.5km pavement diagonal stripes", roadFixturesSource.includes("export const OBSERVED_PAVEMENT_DIAGONAL_STRIPES") && roadFixturesSource.includes("centerDistanceMeters: 3500") && worldSource.includes("const ObservedPavementDiagonalStripes") && worldSource.includes("<ObservedPavementDiagonalStripes points={points} />")],
  ["3km yellow pavement stripes", roadFixturesSource.includes("export const OBSERVED_YELLOW_PAVEMENT_STRIPES") && roadFixturesSource.includes("centerDistanceMeters: 3010") && worldSource.includes("OBSERVED_YELLOW_PAVEMENT_STRIPES") && worldSource.includes("vertexColors")],
  ["2.8km sharp-curve signs and hatching", roadFixturesSource.includes("export const OBSERVED_SHARP_CURVE_SIGN") && roadFixturesSource.includes("distanceMeters: 2800") && roadFixturesSource.includes("export const OBSERVED_SHARP_CURVE_HATCHING") && worldSource.includes("const ObservedSharpCurveSigns") && worldSource.includes("<ObservedSharpCurveSigns points={ROAD_RENDER_POINTS} />") && worldSource.includes("OBSERVED_SHARP_CURVE_HATCHING")],
  ["4.7km-4.9km warning stripes", roadFixturesSource.includes("export const OBSERVED_PAVEMENT_WARNING_STRIPES") && roadFixturesSource.includes("centerDistanceMeters: 4700") && roadFixturesSource.includes("centerDistanceMeters: 4900") && worldSource.includes("...OBSERVED_PAVEMENT_WARNING_STRIPES")],
  ["5.9km red pavement chevrons", roadFixturesSource.includes("export const OBSERVED_PAVEMENT_CHEVRONS") && roadFixturesSource.includes("centerDistanceMeters: 5900") && roadFixturesSource.includes("centerDistanceMeters: 6200") && worldSource.includes("const createPavementChevronGeometry") && worldSource.includes("<ObservedPavementChevrons points={points} />")],
  ["6.64km crosswalk, arrows, channelizing, island and pedestrian details", worldSource.includes("<ObservedParkwayCrosswalk points={points} />") && roadFixturesSource.includes("export const OBSERVED_PAVEMENT_DIRECTION_ARROWS") && roadFixturesSource.includes("export const OBSERVED_JUNCTION_CHANNELIZING_STRIPES") && roadFixturesSource.includes("export const OBSERVED_JUNCTION_LANDSCAPED_ISLAND") && roadFixturesSource.includes("export const OBSERVED_JUNCTION_PEDESTRIAN_FENCE") && roadFixturesSource.includes("export const OBSERVED_JUNCTION_PEDESTRIAN_SIGN") && worldSource.includes("createSummitCrosswalkGeometry(points)") && worldSource.includes("<ObservedParkwayCrosswalk points={points} />") && worldSource.includes("const createObservedPavementDirectionArrowGeometry") && worldSource.includes("<ObservedPavementDirectionArrows points={points} />") && worldSource.includes("const createObservedJunctionChannelizingGeometry") && worldSource.includes("<ObservedJunctionChannelizing points={points} />") && worldSource.includes("const createObservedJunctionIslandGeometry") && worldSource.includes("<ObservedJunctionLandscapedIsland points={points} />") && worldSource.includes("const ObservedJunctionPedestrianDetails") && worldSource.includes("<ObservedJunctionPedestrianDetails points={points} />")],
  ["3.2km localized moss overlay", roadFixturesSource.includes("fromDistanceMeters: 3160") && roadFixturesSource.includes("toDistanceMeters: 3250") && roadFixturesSource.includes("side: -1") && worldSource.includes("const createMossPatchGeometry") && worldSource.includes("const mossPatchCount = 128") && worldSource.includes("const faceOffset = lateralOffset - 0.22 - 0.008") && worldSource.includes("<instancedMesh ref={mossRef} args={[mossGeometry, mossMaterial, wallData.mossInstances.length]} />")],
  ["1.8-2.2km and 5.8-5.9km white dashed centerline", roadFixturesSource.includes("export const OBSERVED_WHITE_DASHED_CENTERLINE") && roadFixturesSource.includes("fromDistanceMeters: 1750") && roadFixturesSource.includes("toDistanceMeters: 2297") && roadFixturesSource.includes("export const OBSERVED_ADDITIONAL_WHITE_DASHED_CENTERLINES") && roadFixturesSource.includes("fromDistanceMeters: 5760") && roadFixturesSource.includes("toDistanceMeters: 5970") && worldSource.includes("const CenterLineMarkings") && worldSource.includes("<CenterLineMarkings points={points} samples={samples} paint={whitePaint} />") && roadSamplingSource.includes("WHITE_CENTERLINE_SECTIONS") && roadSamplingSource.includes("getRoadSegmentStyle") && roadSamplingSource.includes("getWhiteCenterLineProgress") && worldSource.includes("createWhiteCenterLineGeometry")],
  ["4.3-4.9km right-side guardrail gap", roadFixturesSource.includes("fromDistanceMeters: 4240") && roadFixturesSource.includes("toDistanceMeters: 4990") && roadFixturesSource.includes("sides: [1]")],
  ["6.0-6.4km observed guardrail gaps", roadFixturesSource.includes("fromDistanceMeters: 5960") && roadFixturesSource.includes("toDistanceMeters: 6040") && roadFixturesSource.includes("fromDistanceMeters: 6040") && roadFixturesSource.includes("toDistanceMeters: 6380")],
  ["observed guardrail gaps and widened virtual collider", roadFixturesSource.includes("export const OBSERVED_GUARDRAIL_GAP") && roadFixturesSource.includes("export const OBSERVED_GUARDRAIL_GAPS") && roadFixturesSource.includes("export const hasVirtualGuardrailAt") && roadFixturesSource.includes("export const hasGuardrailCollisionAt") && roadFixturesSource.includes("VIRTUAL_GUARDRAIL_ROAD_EDGE_CLEARANCE_METERS = 2") && worldSource.includes("barrierAt = hasGuardrailAt") && worldSource.includes("barrierAt(point.distanceMeters - 0.5, side)") && worldSource.includes("barrierAt(point.distanceMeters + 0.5, side)") && worldSource.includes("GUARDRAIL_COLLIDER_SAMPLE_SPACING_METERS, hasGuardrailCollisionAt") && worldSource.includes("transitionSegments") && worldSource.includes("OBSERVED_GUARDRAIL_GAPS")],
  ["tunnel rail omission and side-wall collision", roadFixturesSource.includes("virtualCollider: false") && worldSource.includes("createTunnelWallColliders") && worldSource.includes("TUNNEL_WALL_COLLIDER_SPACING_METERS = 2") && worldSource.includes("<CuboidCollider key={key} args={args} position={position} rotation={rotation} />")],
  ["retaining wall component", worldSource.includes("const RetainingWall")],
  ["3.78km and 4.05km low retaining walls and collision", roadFixturesSource.includes("export const OBSERVED_LOW_RETAINING_WALLS") && roadFixturesSource.includes("fromDistanceMeters: 3770") && roadFixturesSource.includes("toDistanceMeters: 3784") && roadFixturesSource.includes("fromDistanceMeters: 4044") && roadFixturesSource.includes("toDistanceMeters: 4056") && retainingWallSource.includes("...OBSERVED_LOW_RETAINING_WALLS") && worldSource.includes("createRetainingWallColliders(points)") && worldSource.includes("wallColliders.map")],
  ["caution sign component", worldSource.includes("const ObservedRoadsideCautionSign")],
  ["vertical sign texture", worldSource.includes("makeVerticalRoadsideSignTexture")],
  ["caution sign render", worldSource.includes("OBSERVED_ROADSIDE_CAUTION_SIGNS.map") && worldSource.includes("<ObservedRoadsideCautionSign key={sign.distanceMeters}")],
  ["observed traffic sign group", worldSource.includes("const ObservedRoadsideTrafficSignGroup") && worldSource.includes("makeSpeedLimitSignTexture") && worldSource.includes("makeCurveWarningTexture(") && worldSource.includes("<ObservedRoadsideTrafficSignGroup points={ROAD_RENDER_POINTS} />")],
  ["4.4km speed sign and 6.1km double-bend warning sign render", worldSource.includes("const ObservedRoadsideSpeedLimitSign") && worldSource.includes("<ObservedRoadsideSpeedLimitSign key={sign.distanceMeters}") && worldSource.includes("makeCurveWarningTexture(") && worldSource.includes("<ObservedRoadsideDoubleBendWarningSign points={ROAD_RENDER_POINTS} />")],
  ["pavement number component", worldSource.includes("const ObservedPavementNumber") && worldSource.includes("createPavementNumberGeometry")],
  ["chevron render", worldSource.includes("OBSERVED_CURVE_FIXTURE.chevronBoardDistancesMeters.map")],
  ["retaining wall render", worldSource.includes("<RetainingWall points={points} />")],
  ["guardrail sections", worldSource.includes("hasGuardrailAt")],
  ["old generic signs removed", !worldSource.includes("point.distanceMeters % 400 === 0")],
]
const failedObservedFixtureChecks = observedFixtureChecks.filter(([, passed]) => !passed).map(([name]) => name)
if (failedObservedFixtureChecks.length > 0) {
  throw new Error(`Street Viewアセットの検証に失敗しました: ${failedObservedFixtureChecks.join(", ")}`)
}
if (!worldSource.includes("const Guardrails") || !worldSource.includes("createGuardrailGeometry") || !worldSource.includes("const getGuardrailSampleIndices") || !worldSource.includes("getGuardrailSampleIndices(points, side, GUARDRAIL_BEAM_SAMPLE_SPACING_METERS)") || !worldSource.includes("getGuardrailSampleIndices(points, side, GUARDRAIL_COLLIDER_SAMPLE_SPACING_METERS, hasGuardrailCollisionAt)") || !worldSource.includes("hasGuardrailCollisionAt(distanceMeters, side)") || !roadFixturesSource.includes("GUARDRAIL_BEAM_SAMPLE_SPACING_METERS = 1") || !roadFixturesSource.includes("GUARDRAIL_COLLIDER_SAMPLE_SPACING_METERS = 2") || !worldSource.includes("getRoadCorridorNormal(points, pointIndex)") || !roadGeometrySource.includes("export const getRoadCorridorNormal") || !worldSource.includes("railCells.map(({ key, geometry, distant }) => <mesh") || !worldSource.includes("<mesh geometry={railGeometry.weathered}") || !worldSource.includes("<CuboidCollider") || !worldSource.includes("<RigidBody type=\"fixed\" colliders={false}>") || !worldSource.includes("getTurnAngle(points, index) >= 0.08") || !worldSource.includes("position={[segment.midpoint.x, segment.midpoint.y, segment.midpoint.z]}")) {
  throw new Error("ミター接続の連続ガードレール、曲線追従コライダー、または歩行防止コライダーがありません");
}
const textureSource = fs.readFileSync("src/textures.ts", "utf8");
if (!textureSource.includes("export const createTerrainTexture")
  || !worldSource.includes("uvs.push(vertices[index] / TERRAIN_TEXTURE_METERS, vertices[index + 2] / TERRAIN_TEXTURE_METERS)")
  || !worldSource.includes(`geometry.setAttribute(${String.fromCharCode(39)}uv${String.fromCharCode(39)}, new Float32BufferAttribute(uvs, 2))`)
  || !worldSource.includes("getTerrainTint(vertices[index], vertices[index + 2])")
  || !worldSource.includes("new MeshStandardMaterial({ map: terrainTexture, vertexColors: true, roughness: 1 })")) {
  throw new Error("地形のタイルテクスチャ接続がありません");
}
if (!worldSource.includes("createRoadEdgeGeometry") || !worldSource.includes("edgeCells.map(({ key, geometry }) => <mesh") || !worldSource.includes("const CenterLineMarkings") || !worldSource.includes("createWhiteCenterLineGeometry") || !roadSamplingSource.includes("OBSERVED_WHITE_DASHED_CENTERLINE") || textureSource.includes("COLORS.roadCenterLine") || worldSource.includes("centerMarks")) {
  throw new Error("観察区間に応じた道路標示の色・破線表示がありません");
}
if (!fs.readFileSync("src/constants.ts", "utf8").includes("const ORANGE_CENTER_LINE_WIDTH_METERS = 0.14")
  || !worldSource.includes("orangeCenterLineIndices")
  || !worldSource.includes("isPaint && hasOrangeCenterLineAt(midpoint) ? orangeCenterLineIndices : asphaltIndices")
  || !worldSource.includes("appendRoadQuadIndices(target, current[column], next[column], current[column + 1], next[column + 1])")
  || !worldSource.includes("geometry.addGroup(0, asphaltIndices.length, 0)")
  || !worldSource.includes("material={[roadMaterial, orangeCenterLineMaterial]}")
  || worldSource.includes("createCenterLineGeometry(points, 'orange')")
  || worldSource.includes("orange-highlight")) {
  throw new Error("オレンジ中央線が道路面と同一ジオメトリに統合されていません");
}
const roadSurfaceYOffset = Number(constantsSource.match(/const ROAD_SURFACE_Y_OFFSET_METERS = ([\d.]+)/)?.[1]);
const paintThickness = Number(whiteCenterLineSource.match(/const PAVEMENT_MARKING_THICKNESS_METERS = ([\d.]+)/)?.[1]);
if (!worldSource.includes("point.y + ROAD_SURFACE_Y_OFFSET_METERS + getRoadCrossfallHeight(lateralOffset, point.distanceMeters)")
  || !whiteCenterLineSource.includes("ROAD_SURFACE_Y_OFFSET_METERS + PAVEMENT_MARKING_THICKNESS_METERS")
  || !whiteCenterLineSource.includes("getRoadCrossfallHeight(lateral, point.distanceMeters)")
  || !Number.isFinite(roadSurfaceYOffset)
  || !Number.isFinite(paintThickness)
  || paintThickness > 0.001) {
  throw new Error("道路中央線が路面から浮かない舗装面オフセットになっていません");
}
if (!textureSource.includes("image.data.set(createRoadSurfacePixels())")
  || !textureSource.includes("createTexture(ROAD_SURFACE_TEXTURE_SIZE, ROAD_SURFACE_TEXTURE_SIZE")) {
  throw new Error("中立的な灰色の舗装テクスチャがありません");
}
if (!worldSource.includes("useState(false)") || !worldSource.includes("showHistoricBridge && <HistoricPedestrianBridge points={ROAD_RENDER_POINTS} />")
  || !worldSource.includes("onToggleHistoricBridge=") || !minimapSource.includes("aria-pressed={showHistoricBridge}")
  || !minimapSource.includes("旧歩道橋を表示（2018年）") || !routeSource.includes("HISTORIC_PEDESTRIAN_BRIDGE")) {
  throw new Error("旧歩道橋の現況表示と任意切替がありません");
}
if (/StartGate|RouteSign|GuidanceBoard|FinishMarker/.test(worldSource)) {
  throw new Error("現地にない開始ゲートまたは案内看板が残っています");
}
if (!terrainHeightSource.includes("roadHalfWidth = getRoadSurfaceWidthAtDistance(nearestDistanceMeters) / 2") || !terrainHeightSource.includes("nearestDistance - roadHalfWidth") || !terrainHeightSource.includes("getTerrainReferenceHeight(x, z, points, nearestHeight, nearestDistance, roadHalfWidth) - 0.08 - falloff + rolling")) {
  throw new Error("道路脇地形と路面の段差調整がありません");
}
if (!worldSource.includes("const Tunnel") || !worldSource.includes("createTunnelLiningGeometry") || !worldSource.includes("const HistoricTollMarkers")) {
  throw new Error("Issue #21のトンネルまたは旧料金所跡がありません");
}
if (!worldSource.includes("<KilometerPosts points={ROAD_RENDER_POINTS} />") || worldSource.includes("ViewpointDeck") || worldSource.includes("<TeaField />")) {
  throw new Error("100m距離標または新しい区間終点に合わせた景観が不正です");
}
const routeProgressSource = fs.readFileSync("src/routeProgress.ts", "utf8");
const routeMapSource = fs.readFileSync("src/routeMap.ts", "utf8");
const singleQuote = String.fromCharCode(39);
const markerXAttribute = `marker.setAttribute(${singleQuote}cx${singleQuote}, mapPoint.x.toFixed(2))`;
const markerYAttribute = `marker.setAttribute(${singleQuote}cy${singleQuote}, mapPoint.y.toFixed(2))`;
if (!routeProgressSource.includes("export const getRouteDistance") || !routeProgressSource.includes("kilometerPostMeters: Math.min(Math.floor(getRouteHorizontalLength") || !minimapSource.includes("getRouteProgress(playerPosition.x, playerPosition.z)")) {
  throw new Error("ミニマップの100m単位の起点距離計算がありません");
}
if (!routeMapSource.includes("export const getRouteMapPosition") || !minimapSource.includes("getRouteMapPosition(playerPosition.x, playerPosition.z)") || !minimapSource.includes(markerXAttribute) || !minimapSource.includes(markerYAttribute)) {
  throw new Error("ミニマップの現在位置座標更新がありません");
}
if (!minimapSource.includes("aria-label=\"現在位置、キロポスト、移動速度\"") || !minimapSource.includes("Kポスト") || !minimapSource.includes("100m単位の暫定表示") || !minimapSource.includes("movementSpeedRef") || !minimapSource.includes("m/s") || minimapSource.includes("区間通称") || minimapSource.includes("routeProgress.nickname") || !routeProgressSource.includes("kilometerPostMeters: Math.min(Math.floor(getRouteHorizontalLength")) {
  throw new Error("ミニマップ下の距離・速度表示または暫定表示の説明がありません");
}
if (!minimapSource.includes("useTeleport()") || !minimapSource.includes("起点へ戻る") || !minimapSource.includes("起点へ移動") || !minimapSource.includes("キャンセル")) {
  throw new Error("確認操作付きの起点再配置がありません");
}
for (const nickname of ["アンデス直線", "S字", "小おでん", "おでん屋コーナー", "Z2コーナー", "ヘアピン", "２輪スリップ", "料金所跡最終コーナー"]) {
  if (routeProgressSource.includes(nickname)) throw new Error(`未確認の通称が進捗データに残っています: ${nickname}`);
}
const unconfirmedNickname = "nickname: " + String.fromCharCode(39) + "通称未確認" + String.fromCharCode(39);
if (!routeProgressSource.includes(unconfirmedNickname)) {
  throw new Error("未確認区間の通称表示が明示されていません");
}
console.log(`ルート・導線・質感確認: 距離標アンカー${anchors.length}点 / 100m間隔 / 中心線${centerline.length}点 / 最大10m間隔 / 水平長${horizontalLength.toFixed(2)}m / 全長${routeLength.toFixed(2)}m / 1mスケール / 車道幅${widthProfile[0].width}m→${widthProfile[1].width}m（${widthProfile[1].distance}m） / 路肩は暫定左右各${shoulderWidthPerSide}m / トンネル${tunnelOfficialLength}m / 旧料金所跡2点 / 樹木${forestSpacing}m・低木${shrubSpacing}m間隔 / 徒歩導線 / 車両コードなし`);
'

node "${repo_root}/scripts/verify-route-progress.mjs"
node "${repo_root}/scripts/verify-distance-posts.mjs"
node "${repo_root}/scripts/verify-course-arrival.mjs"
node "${repo_root}/scripts/verify-terrain-index.mjs"
node "${repo_root}/scripts/verify-terrain-tint.mjs"
node "${repo_root}/scripts/verify-terrain-surface.mjs"
node "${repo_root}/scripts/verify-land-use-tint.mjs"
node "${repo_root}/scripts/verify-terrain-reference.mjs"
node "${repo_root}/scripts/verify-terrain-reference-spacing.mjs"
node "${repo_root}/scripts/verify-sky-atmosphere.mjs"
node "${repo_root}/scripts/verify-distant-terrain.mjs"
node "${repo_root}/scripts/verify-folded-terrain.mjs"
node "${repo_root}/scripts/verify-terrain-relief.mjs"
node "${repo_root}/scripts/verify-shizuoka-ground-profile.mjs"
node "${repo_root}/scripts/verify-shizuoka-terrain.mjs"
node "${repo_root}/scripts/verify-shizuoka-roadside-grid.mjs"
node "${repo_root}/scripts/verify-shizuoka-roadside-lp.mjs"
node "${repo_root}/scripts/verify-terrain-refinement.mjs"
node "${repo_root}/scripts/verify-terrain-placement.mjs"
node "${repo_root}/scripts/verify-shizuoka-roadside.mjs"
node "${repo_root}/scripts/verify-shizuoka-cross-sections.mjs"
node "${repo_root}/scripts/verify-cross-section-extension.mjs"
node "${repo_root}/scripts/verify-terrain-cross-section-limit.mjs"
node "${repo_root}/scripts/verify-near-road-ground.mjs"
node "${repo_root}/scripts/verify-summit-terrain.mjs"
node "${repo_root}/scripts/verify-terrain-clearance.mjs"
node "${repo_root}/scripts/verify-drainage-shoulder.mjs"
node "${repo_root}/scripts/verify-road-shoulder-join.mjs"
node "${repo_root}/scripts/verify-terrain-route-ends.mjs"
python3 "${repo_root}/scripts/compare-mlit-road.py"
python3 "${repo_root}/scripts/fit-shizuoka-road-profile.py"
node "${repo_root}/scripts/verify-estimated-elevation.mjs"
node "${repo_root}/scripts/verify-shizuoka-render-profile.mjs"
node "${repo_root}/scripts/verify-shizuoka-summit-profile.mjs"
node "${repo_root}/scripts/verify-hillside.mjs"
node "${repo_root}/scripts/verify-retaining-wall.mjs"
node "${repo_root}/scripts/verify-forest-geometry.mjs"
node "${repo_root}/scripts/verify-bark-surface.mjs"
node "${repo_root}/scripts/verify-forest-contact-shadows.mjs"
node "${repo_root}/scripts/verify-forest-infill.mjs"
node "${repo_root}/scripts/verify-vegetation-map.mjs"
node "${repo_root}/scripts/verify-forest-community.mjs"
node "${repo_root}/scripts/verify-shizuoka-pine-stands.mjs"
node "${repo_root}/scripts/verify-vegetation-ground-tint.mjs"
node "${repo_root}/scripts/verify-canopy-community.mjs"
node "${repo_root}/scripts/verify-mapped-buildings.mjs"
node "${repo_root}/scripts/verify-building-entrances.mjs"
node "${repo_root}/scripts/verify-building-window-clearance.mjs"
node "${repo_root}/scripts/verify-building-rooftop.mjs"
node "${repo_root}/scripts/verify-building-facade-surface.mjs"
node "${repo_root}/scripts/verify-plateau-road-areas.mjs"
node "${repo_root}/scripts/audit-plateau-road-widths.mjs"
node "${repo_root}/scripts/verify-plateau-junction.mjs"
node "${repo_root}/scripts/verify-plateau-intersection.mjs"
node "${repo_root}/scripts/verify-plateau-upper-junction.mjs"
node "${repo_root}/scripts/verify-woodland.mjs"
node "${repo_root}/scripts/verify-maff-farmland.mjs"
node "${repo_root}/scripts/verify-tea-parcels.mjs"
node "${repo_root}/scripts/verify-utility-lines.mjs"
node "${repo_root}/scripts/verify-digital-tower.mjs"
node "${repo_root}/scripts/verify-canopy-lod.mjs"
node "${repo_root}/scripts/verify-canopy-fade.mjs"
node "${repo_root}/scripts/verify-tree-billboard.mjs"
node "${repo_root}/scripts/verify-mobile-graphics.mjs"
node "${repo_root}/scripts/verify-route-frame.mjs"
node "${repo_root}/scripts/verify-terrain-budget.mjs"
node "${repo_root}/scripts/verify-conifer-lod.mjs"
node "${repo_root}/scripts/verify-pine-canopy.mjs"
node "${repo_root}/scripts/verify-broadleaf-detail.mjs"
node "${repo_root}/scripts/verify-broadleaf-sprays.mjs"
node "${repo_root}/scripts/verify-broadleaf-surface.mjs"
node "${repo_root}/scripts/verify-broadleaf-fringe.mjs"
node "${repo_root}/scripts/verify-conifer-detail.mjs"
node "${repo_root}/scripts/verify-forest-understory.mjs"
node "${repo_root}/scripts/verify-understory-hierarchy.mjs"
node "${repo_root}/scripts/verify-hillside-ground-cover.mjs"
node "${repo_root}/scripts/verify-roadside-grass.mjs"
node "${repo_root}/scripts/verify-shizuoka-horizon.mjs"
node "${repo_root}/scripts/verify-shizuoka-surroundings.mjs"
node "${repo_root}/scripts/verify-distant-forest-canopy.mjs"
node "${repo_root}/scripts/verify-distant-canopy-adaptive.mjs"
node "${repo_root}/scripts/verify-woodland-flight-detail.mjs"
node "${repo_root}/scripts/verify-tree-trunk-collision.mjs"
node "${repo_root}/scripts/verify-tree-root-detail.mjs"
node "${repo_root}/scripts/verify-tree-growth-orientation.mjs"
node "${repo_root}/scripts/verify-horizon-woodland.mjs"
node "${repo_root}/scripts/verify-fuji-landscape.mjs"
node "${repo_root}/scripts/verify-izu-landscape.mjs"
node "${repo_root}/scripts/verify-tunnel-cover.mjs"
node "${repo_root}/scripts/verify-tunnel-lining.mjs"
node "${repo_root}/scripts/verify-road-leaf-litter.mjs"
node "${repo_root}/scripts/verify-roadside-thicket.mjs"
node "${repo_root}/scripts/verify-road-paint.mjs"
node "${repo_root}/scripts/verify-road-surface.mjs"
python3 "${repo_root}/scripts/derive-shizuoka-road-appearance.py" --check
python3 "${repo_root}/scripts/verify-shizuoka-road-appearance.py"
node "${repo_root}/scripts/verify-road-appearance.mjs"
node "${repo_root}/scripts/verify-road-repairs.mjs"
node "${repo_root}/scripts/verify-road-cracks.mjs"
node "${repo_root}/scripts/verify-road-repair-material.mjs"
node "${repo_root}/scripts/verify-road-crossfall.mjs"
node "${repo_root}/scripts/verify-observed-road-widths.mjs"
python3 "${repo_root}/scripts/derive-shizuoka-road-network-profiles.py" --check
node "${repo_root}/scripts/derive-observed-road-centers.mjs" --check
node "${repo_root}/scripts/verify-shizuoka-road-network-profiles.mjs"
node "${repo_root}/scripts/derive-shizuoka-local-road-profiles.mjs" --check
node "${repo_root}/scripts/verify-shizuoka-local-road-profiles.mjs"
node "${repo_root}/scripts/derive-observed-road-centers.mjs" --check
node "${repo_root}/scripts/derive-observed-road-width-extensions.mjs" --check
node "${repo_root}/scripts/verify-aerial-road-markings.mjs"
node "${repo_root}/scripts/verify-aerial-curve-markings.mjs"
node "${repo_root}/scripts/verify-aerial-road-lettering.mjs"
node "${repo_root}/scripts/verify-forest-leaf-litter.mjs"
node "${repo_root}/scripts/verify-aerial-road-median.mjs"
node "${repo_root}/scripts/verify-aerial-canopy.mjs"
node "${repo_root}/scripts/verify-shizuoka-canopy-heights.mjs"
node "${repo_root}/scripts/verify-canopy-crown-widths.mjs"
node "${repo_root}/scripts/verify-canopy-colors.mjs"
node "${repo_root}/scripts/verify-outer-canopy.mjs"
node "${repo_root}/scripts/verify-summit-road-surface.mjs"
node "${repo_root}/scripts/verify-summit-crosswalks.mjs"
node "${repo_root}/scripts/verify-summit-approach-markings.mjs"
node "${repo_root}/scripts/derive-road-crossfall.mjs" --check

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

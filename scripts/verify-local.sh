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
const distances = [...routeSource.matchAll(/distanceMeters: (\d+)/g)].map((match) => Number(match[1]));
const steps = distances.slice(1).map((value, index) => value - distances[index]);
if (distances.length !== 24 || distances[0] !== 0 || distances.at(-1) !== 2300 || steps.some((step) => step !== 100)) {
  throw new Error("実寸ルートの100m間隔が不正です");
}
if (!fs.readFileSync("src/constants.ts", "utf8").includes("worldUnitsPerMeter: 1")) {
  throw new Error("1ワールド単位=1mの設定がありません");
}
if (/Vehicle|Seat|ParkwayVehicle/.test(fs.readFileSync("src/World.tsx", "utf8"))) {
  throw new Error("徒歩化後の車両コードが残っています");
}
console.log("ルート不変条件確認: 24点 / 100m間隔 / 1mスケール / 車両コードなし");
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

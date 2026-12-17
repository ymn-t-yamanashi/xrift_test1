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

#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
world="$root/nihondaira-world"
expected_id="145b26e0-e5cc-4d75-abd2-5293165cd53a"

node - "$world/.xrift/world.json" "$expected_id" <<'NODE'
const fs = require('node:fs')
const [file, expected] = process.argv.slice(2)
if (!fs.existsSync(file) || JSON.parse(fs.readFileSync(file, 'utf8')).id !== expected) {
  console.error('既存ワールドのIDを確認できないため、アップロードを中止します。')
  process.exit(1)
}
NODE
if [ -n "$(git -C "$root" status --porcelain --untracked-files=normal -- nihondaira-world)" ]; then
  echo "ワールドに未コミットの変更があるため、アップロードを中止します。" >&2
  exit 1
fi
if [ "${1:-}" = "--check" ]; then
  echo "既存ワールドIDとコミット済みの状態を確認しました。"
  exit 0
fi
if [ "$#" -ne 0 ]; then
  echo "使い方: bash scripts/upload-world.sh [--check]" >&2
  exit 1
fi
cd "$world"
exec npx --yes @xrift/cli@0.27.0 upload world

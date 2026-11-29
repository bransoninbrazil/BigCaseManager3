#!/bin/sh
# 用法：sh scripts/check-modules.sh [模块名]   —— 只打 OK/FAILED + 条数
set -u
cd "$(dirname "$0")/.."
NM="${NM:-/workspace/bcm-320/ui/node_modules}"
[ -e node_modules ] || ln -s "$NM" node_modules
fail=0
if node_modules/.bin/tsc -p tsconfig.json >/tmp/bcm2-tsc.log 2>&1; then echo "tsc OK"; else echo "tsc FAILED $(grep -c 'error TS' /tmp/bcm2-tsc.log)"; fail=1; fi
node scripts/check-boundaries.mjs | tail -1 || fail=1
target="${1:-}"
if [ -n "$target" ]; then set -- "src/modules/$target" tests/invariants; else set --; fi
if node_modules/.bin/vitest run "$@" >/tmp/bcm2-vitest.log 2>&1; then echo "vitest OK $(grep -Eo 'Tests +[0-9]+ passed' /tmp/bcm2-vitest.log | head -1)"; else echo "vitest FAILED $(grep -E '^ +Tests ' /tmp/bcm2-vitest.log | head -1)"; fail=1; fi
exit $fail

#!/bin/bash
# Everything a pull request has to pass. Needs Node 22 and, on the first run, the npm registry. No keys and no services.
# Used by .github/workflows/test.yml and by people and agents before they open a pull request.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== Tests"
node --test --test-reporter=dot

echo "== Site build, strict"
cd _web
# Install only when the lockfile is newer than the last install
[ node_modules/.package-lock.json -nt package-lock.json ] || npm ci --no-audit --no-fund
STRICT=1 npm run build
cd ..

echo "== Acceptance tests, on the built site"
node --test --test-reporter=dot acceptance/*.mjs

echo "== All checks passed"

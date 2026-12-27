#!/usr/bin/env bash
# Run with bash from any directory; the checkout's lockfile is authoritative.
set -euo pipefail

usage() {
  cat <<'USAGE'
Usage: bash scripts/setup-browser-env.sh [--check | --install [--with-deps]]
  --check       Verify the installed locked Playwright version and launch all
                three engines headlessly (default; no installation).
  --install     Run npm ci, install the matching browser binaries, then verify.
  --with-deps   With --install only: also install Playwright OS dependencies.
                Requires an environment that authorizes system package changes.
USAGE
}

mode=check
with_deps=false
case "${1:-}" in
  "") ;;
  --check) shift ;;
  --install) mode=install; shift ;;
  -h|--help) usage; exit 0 ;;
  *) usage >&2; exit 2 ;;
esac
if [[ "${1:-}" == --with-deps && "$mode" == install ]]; then
  with_deps=true
  shift
fi
if (( $# != 0 )); then
  usage >&2
  exit 2
fi

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
if ! command -v node >/dev/null 2>&1; then
  echo "Browser setup requires Node.js on PATH." >&2
  exit 1
fi
if [[ ! -f package-lock.json ]]; then
  echo "Missing checkout package-lock.json." >&2
  exit 1
fi
echo "Node: $(node --version)"
if [[ "$mode" == install ]]; then
  if ! command -v npm >/dev/null 2>&1; then
    echo "Browser installation requires npm on PATH." >&2
    exit 1
  fi
  npm ci
fi

# Check all three installed Playwright packages before invoking its CLI. Never use npx to fetch
# a different Playwright version or silently fall back to a system browser.
node --input-type=module <<'NODE'
import { readFileSync } from 'node:fs';
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
for (const name of ['@playwright/test', 'playwright', 'playwright-core']) {
  const path = 'node_modules/' + name;
  const expected = lock.packages?.[path]?.version;
  if (!expected) throw new Error('No ' + name + ' version in package-lock.json');

  let actual;
  try {
    actual = JSON.parse(readFileSync(path + '/package.json', 'utf8')).version;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    console.error('Missing installed ' + name + '. Run bash scripts/setup-browser-env.sh --install in an authorized checkout first.');
    process.exit(1);
  }
  if (actual !== expected) {
    console.error('Playwright mismatch (' + name + '): locked ' + expected + ', installed ' + actual + '. Run --install to restore locked dependencies.');
    process.exit(1);
  }
  console.log(name + ': ' + actual + ' (matches lockfile)');
}
NODE

if [[ "$mode" == install ]]; then
  if [[ "$with_deps" == true ]]; then
    ./node_modules/.bin/playwright install --with-deps chromium firefox webkit
  else
    ./node_modules/.bin/playwright install chromium firefox webkit
  fi
fi

# Use only an in-memory page. No production endpoint or test fixture is needed.
node --input-type=module <<'NODE'
import { chromium, firefox, webkit } from '@playwright/test';

let failed = false;
for (const [name, engine] of Object.entries({ chromium, firefox, webkit })) {
  let browser;
  try {
    browser = await engine.launch({ headless: true, timeout: 30_000 });
    const context = await browser.newContext();
    await context.route('**/*', route => route.abort());
    const page = await context.newPage();
    await page.setContent('<h1>browser setup check</h1>', { timeout: 10_000 });
    const text = await page.locator('h1').textContent({ timeout: 5_000 });
    if (text !== 'browser setup check') throw new Error('Unexpected page content');
    console.log(`PASS ${name} ${browser.version()}`);
  } catch (error) {
    failed = true;
    console.error(`FAIL ${name}: ${error.message}`);
  } finally {
    if (browser) {
      try {
        await browser.close();
      } catch (error) {
        failed = true;
        console.error(`FAIL ${name} cleanup: ${error.message}`);
      }
    }
  }
}
if (failed) process.exitCode = 1;
else console.log('All three browser engines launched successfully.');
NODE

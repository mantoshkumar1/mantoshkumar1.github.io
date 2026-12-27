import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const packages = ['@playwright/test', 'playwright', 'playwright-core'];
const engines = ['chromium', 'firefox', 'webkit'];
const lock = JSON.parse(readFileSync(path.join(root, 'package-lock.json'), 'utf8'));

// Run the real setup script inside a disposable checkout. The npm CLI and
// Playwright engine fixtures record calls rather than downloading or launching.
function fixture(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'browser-setup-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const write = (name, data, mode = 0o644) => {
    const target = path.join(dir, name);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, data, { mode });
  };
  const script = 'scripts/setup-browser-env.sh';
  write(script, readFileSync(path.join(root, script)));
  copyFileSync(path.join(root, 'package-lock.json'), path.join(dir, 'package-lock.json'));
  for (const name of packages) {
    const version = lock.packages['node_modules/' + name].version;
    write('node_modules/' + name + '/package.json', JSON.stringify({
      name, version, type: 'module', ...(name === '@playwright/test' ? { exports: './index.js' } : {}),
    }));
  }
  write('bin/npm', '#!/bin/bash\nprintf "npm:%s\\n" "$*" >> "$TRACE"\nexit "${NPM_EXIT:-0}"\n', 0o755);
  write('bin/npx', '#!/bin/bash\nprintf "unexpected:npx\\n" >> "$TRACE"\nexit 99\n', 0o755);
  write('node_modules/.bin/playwright',
    '#!/bin/bash\nprintf "playwright:%s\\n" "$*" >> "$TRACE"\nexit "${PLAYWRIGHT_EXIT:-0}"\n', 0o755);
  write('node_modules/@playwright/test/index.js', `
import { appendFileSync } from 'node:fs';
const record = value => appendFileSync(process.env.TRACE, value + '\\n');
function engine(name) {
  return { async launch(options) {
    record('launch:' + name + ':' + options.headless);
    if (process.env.FAIL_LAUNCH === name) throw new Error('fixture launch failure');
    return {
      version: () => 'fixture',
      async newContext() {
        return {
          async route(pattern, handler) {
            if (pattern !== '**/*') throw new Error('unexpected route pattern');
            let aborted = false;
            await handler({ abort() { aborted = true; } });
            if (!aborted) throw new Error('fixture route was not aborted');
          },
          async newPage() {
            return {
              async setContent(html) {
                if (html !== '<h1>browser setup check</h1>') throw new Error('unexpected fixture content');
              },
              locator(selector) {
                if (selector !== 'h1') throw new Error('unexpected selector');
                return { async textContent() {
                  return process.env.FAIL_CONTENT === name ? 'unexpected' : 'browser setup check';
                } };
              },
            };
          },
        };
      },
      async close() {
        record('close:' + name);
        if (process.env.FAIL_CLOSE === name) throw new Error('fixture cleanup failure');
      },
    };
  } };
}
export const chromium = engine('chromium');
export const firefox = engine('firefox');
export const webkit = engine('webkit');
`);
  const trace = path.join(dir, 'trace');
  return {
    write,
    remove: name => rmSync(path.join(dir, name), { recursive: true, force: true }),
    run(args = [], overrides = {}) {
      write('trace', '');
      const result = spawnSync('bash', [path.join(dir, script), ...args], {
        // Deliberately run outside the fixture checkout.
        cwd: tmpdir(),
        encoding: 'utf8',
        timeout: 20_000,
        env: {
          PATH: [path.join(dir, 'bin'), path.dirname(process.execPath), '/usr/bin', '/bin'].join(path.delimiter),
          HOME: dir,
          TRACE: trace,
          ...overrides,
        },
      });
      assert.ifError(result.error);
      assert.equal(result.signal, null);
      return { ...result, calls: readFileSync(trace, 'utf8').trim().split('\n').filter(Boolean) };
    },
  };
}

const launches = engines.flatMap(name => ['launch:' + name + ':true', 'close:' + name]);
function expectSuccess(result, expected = launches) {
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.calls, expected);
  for (const engine of engines) assert.ok(result.stdout.includes('PASS ' + engine));
  assert.match(result.stdout, /All three browser engines launched successfully/);
}
function expectEarlyFailure(result, message, status = 1, expected = []) {
  assert.equal(result.status, status, result.stdout + result.stderr);
  assert.match(result.stderr, message);
  assert.deepEqual(result.calls, expected);
  assert.doesNotMatch(result.stdout, /All three browser engines launched successfully/);
}

test('default and explicit check launch every engine without installing', t => {
  const f = fixture(t);
  expectSuccess(f.run());
  expectSuccess(f.run(['--check']));
});

test('help and invalid options do not invoke any tools', t => {
  const f = fixture(t);
  const help = f.run(['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Usage:/);
  assert.deepEqual(help.calls, []);
  for (const args of [['--unknown'], ['--check', '--with-deps'], ['--install', '--extra']]) {
    expectEarlyFailure(f.run(args), /Usage:/, 2);
  }
});

test('missing checkout lockfile fails before installation or launch', t => {
  const f = fixture(t);
  f.remove('package-lock.json');
  expectEarlyFailure(f.run(['--install']), /Missing checkout package-lock.json/);
});

for (const name of packages) {
  test('missing installed ' + name + ' gives repair instructions', t => {
    const f = fixture(t);
    f.remove('node_modules/' + name);
    const result = f.run(['--check']);
    expectEarlyFailure(result, /Run bash scripts\/setup-browser-env.sh --install/);
    assert.ok(result.stderr.includes('Missing installed ' + name));
  });

  test('version mismatch in ' + name + ' blocks browser launch', t => {
    const f = fixture(t);
    f.write('node_modules/' + name + '/package.json', JSON.stringify({ version: '0.0.0' }));
    const result = f.run(['--check']);
    expectEarlyFailure(result, /Playwright mismatch/);
    assert.ok(result.stderr.includes('Playwright mismatch (' + name + ')'));
  });
}

test('installation uses npm ci and the local CLI before launches', t => {
  const f = fixture(t);
  expectSuccess(f.run(['--install']),
    ['npm:ci', 'playwright:install chromium firefox webkit', ...launches]);
});

test('explicit with-deps reaches the local CLI only for install', t => {
  const f = fixture(t);
  expectSuccess(f.run(['--install', '--with-deps']),
    ['npm:ci', 'playwright:install --with-deps chromium firefox webkit', ...launches]);
});

test('npm failure stops before browser installation', t => {
  const f = fixture(t);
  const result = f.run(['--install'], { NPM_EXIT: '7' });
  assert.equal(result.status, 7);
  assert.deepEqual(result.calls, ['npm:ci']);
});

test('browser installation failure stops before launches', t => {
  const f = fixture(t);
  const result = f.run(['--install'], { PLAYWRIGHT_EXIT: '9' });
  assert.equal(result.status, 9);
  assert.deepEqual(result.calls, ['npm:ci', 'playwright:install chromium firefox webkit']);
});

test('a launch failure returns nonzero and still checks the next engine', t => {
  const result = fixture(t).run(['--check'], { FAIL_LAUNCH: 'firefox' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /FAIL firefox: fixture launch failure/);
  assert.match(result.stdout, /PASS webkit/);
  assert.doesNotMatch(result.stdout, /All three browser engines launched successfully/);
  assert.deepEqual(result.calls, launches.filter(call => call !== 'close:firefox'));
});

test('unexpected page content fails, closes the browser and continues', t => {
  const result = fixture(t).run(['--check'], { FAIL_CONTENT: 'chromium' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /FAIL chromium: Unexpected page content/);
  assert.match(result.stdout, /PASS webkit/);
  assert.doesNotMatch(result.stdout, /All three browser engines launched successfully/);
  assert.deepEqual(result.calls, launches);
});

test('cleanup failure returns nonzero and still checks remaining engines', t => {
  const result = fixture(t).run(['--check'], { FAIL_CLOSE: 'chromium' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /FAIL chromium cleanup: fixture cleanup failure/);
  assert.match(result.stdout, /PASS webkit/);
  assert.doesNotMatch(result.stdout, /All three browser engines launched successfully/);
  assert.deepEqual(result.calls, launches);
});

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, 'dist');
const privacySource = readFileSync(path.join(root, 'privacy/index.html'), 'utf8');
const config = JSON.parse(readFileSync(path.join(root, 'seo.config.json'), 'utf8'));
const privacyUrl = new URL('/privacy/', config.site.url).href;
const privateAssetPaths = [
  'assets/.DS_Store',
  'assets/original-vision',
  'assets/seo/social-default.png',
  'assets/ui-versions',
  'assets/vision',
];
const sourceOnlyPaths = [
  '.github', 'AGENTS.md', 'VISION.md', 'chat-worker', 'docs',
  'knowledge', 'node_modules', 'scripts', 'templates',
];

function body(html) {
  const match = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  assert.ok(match, 'Privacy HTML must contain a complete body');
  return match[1].replace(/[\t ]+$/gm, '');
}

function assertPrivacyOutput(directory) {
  const privacyPath = path.join(directory, 'privacy/index.html');
  assert.ok(existsSync(privacyPath), 'Pages artifact is missing /privacy/');
  const html = readFileSync(privacyPath, 'utf8');
  assert.equal(body(html), body(privacySource), 'Built privacy body must match its actual source');
  assert.ok(html.includes('<!-- seo:generated:start -->'), 'Built privacy page needs generated metadata');
  assert.ok(html.includes('<link rel="canonical" href="' + privacyUrl + '" />'), 'Built privacy canonical must match site configuration');
  const sitemap = readFileSync(path.join(directory, 'sitemap.xml'), 'utf8');
  assert.ok(sitemap.includes('<loc>' + privacyUrl + '</loc>'), 'Built sitemap must include /privacy/');
  const home = readFileSync(path.join(directory, 'index.html'), 'utf8');
  assert.match(home, /<a href="privacy\/">Privacy<\/a>/, 'Built homepage must link to its privacy page');
}

test('actual Pages build delivers the linked privacy page without publishing private source', () => {
  const result = spawnSync(process.execPath, [path.join(root, 'scripts/build-pages.mjs')], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(result.error, undefined, result.error?.message);
  assert.equal(result.status, 0, String(result.stdout) + String(result.stderr));
  assertPrivacyOutput(output);
  for (const excluded of [...privateAssetPaths, ...sourceOnlyPaths]) {
    assert.equal(existsSync(path.join(output, excluded)), false, 'Private/source path leaked: ' + excluded);
  }

  const negative = mkdtempSync(path.join(tmpdir(), 'pages-public-output-'));
  const broken = path.join(negative, 'dist');
  try {
    cpSync(output, broken, { recursive: true });
    rmSync(path.join(broken, 'privacy'), { recursive: true });
    assert.throws(
      () => assertPrivacyOutput(broken),
      { name: 'AssertionError', message: 'Pages artifact is missing /privacy/' },
      'Removing only the privacy output must be detected',
    );
    assertPrivacyOutput(output);
  } finally {
    rmSync(negative, { recursive: true, force: true });
  }
});


test('actual Pages output passes the final SEO audit only with exact verification bytes and valid real pages', async () => {
  const { writeFileSync, mkdirSync } = await import('node:fs');
  const verificationName = 'google10e2869e3c05c107.html';
  const verificationBytes = Buffer.from('google-site-verification: google10e2869e3c05c107.html', 'utf8');
  const runFinalAudit = (directory) => spawnSync(process.execPath, [path.join(root, 'scripts/seo-audit.mjs')], {
    cwd: root,
    env: { ...process.env, SITE_ROOT: directory },
    encoding: 'utf8',
  });
  const assertAuditPasses = (directory) => {
    const result = runFinalAudit(directory);
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 0, String(result.stdout) + String(result.stderr));
    assert.match(result.stdout, /Exact Google verification document validated/);
  };

  const build = spawnSync(process.execPath, [path.join(root, 'scripts/build-pages.mjs')], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(build.error, undefined, build.error?.message);
  assert.equal(build.status, 0, String(build.stdout) + String(build.stderr));
  assert.deepEqual(readFileSync(path.join(output, verificationName)), verificationBytes);
  for (const xml of ['sitemap.xml', 'feed.xml']) {
    assert.ok(!readFileSync(path.join(output, xml), 'utf8').includes(verificationName), `${xml} must exclude verification document`);
  }
  assertAuditPasses(output);

  const cases = [
    ['missing verification file', (directory) => rmSync(path.join(directory, verificationName)),
      /missing verification document in built output/],
    ['same-length altered verification file', (directory) => {
      const changed = Buffer.from(verificationBytes);
      changed[0] ^= 1;
      writeFileSync(path.join(directory, verificationName), changed);
    }, /verification document must be a regular file with the exact owner-supplied bytes/],
    ['non-file verification path', (directory) => {
      rmSync(path.join(directory, verificationName));
      mkdirSync(path.join(directory, verificationName));
    }, /missing verification document in built output/],
    ['unexpected verification document', (directory) => {
      writeFileSync(path.join(directory, 'googleunexpected.html'), verificationBytes);
    }, /googleunexpected\.html: missing /],
    ['real page missing title', (directory) => {
      const homepage = path.join(directory, 'index.html');
      const original = readFileSync(homepage, 'utf8');
      const broken = original.replace(/<title>[^<]+<\/title>/i, '');
      assert.notEqual(broken, original, 'Title mutation must change the homepage');
      writeFileSync(homepage, broken);
    }, /index\.html: missing .*title/],
  ];
  const negative = mkdtempSync(path.join(tmpdir(), 'pages-verification-audit-'));
  try {
    for (const [name, mutate, expected] of cases) {
      const broken = path.join(negative, 'dist');
      cpSync(output, broken, { recursive: true });
      mutate(broken);
      const result = runFinalAudit(broken);
      assert.equal(result.error, undefined, result.error?.message);
      assert.equal(result.status, 1, `${name}: ${result.stdout}${result.stderr}`);
      assert.match(result.stderr, expected, name);
      rmSync(broken, { recursive: true, force: true });
    }
    assertAuditPasses(output);
  } finally {
    rmSync(negative, { recursive: true, force: true });
  }
});

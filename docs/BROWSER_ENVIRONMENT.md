# Shared browser environment

GitHub Actions runs the required end-to-end tests. Use this local setup only to investigate a specific problem. Missing local browsers do not block a draft or require a second run after CI passes.

Use the same repository setup for Codex, Claude, and local development. Run these commands in an isolated checkout of the exact branch being tested, using the repository lockfile and a compatible Node.js/npm toolchain (Node 22 is the CI baseline).

```bash
# One-time provisioning in an environment already authorized to install packages
bash scripts/setup-browser-env.sh --install

# On later sessions, check the existing installation without installing anything
bash scripts/setup-browser-env.sh --check
```

For a fresh Linux environment that explicitly permits OS package installation, the provisioning command can include `--with-deps`. That option invokes Playwright's system dependency installer and may require administrator privileges. Do not use it to work around a runner's permissions.

The installer uses `npm ci` (which replaces `node_modules`) and the checkout's own Playwright executable. Playwright reuses its normal browser cache, including an existing runner-provided `PLAYWRIGHT_BROWSERS_PATH`. Playwright may remove browser builds it considers unused during installation, so use a cache isolated by worker or compatible checkout when other jobs could still need older builds. Package and browser downloads require the environment's authorized registry and CDN access. Keep dependency and browser caches scoped to compatible lockfile, OS and architecture versions; never copy them from untrusted sources. The script does not configure provider accounts, secrets, workflows or worker schedules.

Use the install command as the setup hook wherever a worker already has an authorized persistent checkout or environment setup hook. If the worker has only remote GitHub access or lacks package/CDN access, the script cannot provision that worker remotely. Report the specific missing capability; do not repeatedly probe or bypass it.

A successful check means the installed `@playwright/test`, `playwright`, and `playwright-core` versions match their lockfile entries and Chromium, Firefox and WebKit can each open an in-memory page headlessly. Failure returns a nonzero exit code and prints the affected engine or prerequisite. Retain the output with the exact checkout and environment identity.

For the actual website test suite, continue to use the existing commands:

```bash
npm run verify:browser
```

The setup check is not website test evidence, physical Safari/device evidence, or a replacement for the existing CI, protected tests, independent review or release requirements described in [release confidence](RELEASE_CONFIDENCE.md).

## Regression tests

Run `node --test tests/browser-setup.test.mjs` to exercise the real setup script against isolated local command and browser fixtures. The tests need Node.js and Bash but no browser downloads or installed Playwright packages. They cover successful checks, installation ordering, version mismatches, missing dependencies, and failure propagation. Technical SEO CI runs this suite and separately runs `--check` against the actual installed browsers before the existing website browser suite. Fixture results do not establish real browser launch capability.

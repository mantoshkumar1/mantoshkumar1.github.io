import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const paths = {
  package: path.join(root, "package.json"),
  workerPackage: path.join(root, "chat-worker/package.json"),
  technicalWorkflow: path.join(root, ".github/workflows/technical-seo.yml"),
  protectedWorkflow: path.join(root, ".github/workflows/protected-paths.yml"),
  pagesOutputTest: path.join(root, "tests/pages-public-output.test.mjs")
};

function readInputs(overrides = {}) {
  return {
    package: overrides.package ?? JSON.parse(readFileSync(paths.package, "utf8")),
    workerPackage: overrides.workerPackage ?? JSON.parse(readFileSync(paths.workerPackage, "utf8")),
    technicalWorkflow: overrides.technicalWorkflow ?? readFileSync(paths.technicalWorkflow, "utf8"),
    protectedWorkflow: overrides.protectedWorkflow ?? readFileSync(paths.protectedWorkflow, "utf8"),
    pagesOutputTest: overrides.pagesOutputTest ?? readFileSync(paths.pagesOutputTest, "utf8")
  };
}

function splitSupportedChain(raw, label) {
  if (typeof raw !== "string" || raw.length === 0) throw new Error(label + ": missing command");
  if (/[\r\n;|#]/.test(raw)) throw new Error(label + ": unsupported shell syntax or comment");
  const commands = raw.split(/\s*&&\s*/).map((command) => command.trim());
  if (commands.some((command) => !command)) throw new Error(label + ": empty command in chain");
  return commands;
}

function expandScript(pkg, scriptName, namespace, packages, stack = []) {
  if (stack.includes(namespace + ":" + scriptName)) {
    throw new Error("cyclic npm script alias: " + [...stack, namespace + ":" + scriptName].join(" -> "));
  }
  const raw = pkg.scripts?.[scriptName];
  if (typeof raw !== "string") throw new Error("unrecognized npm script alias: " + namespace + ":" + scriptName);
  return splitSupportedChain(raw, namespace + ":" + scriptName).flatMap((command) =>
    expandCommand(command, namespace, packages, [...stack, namespace + ":" + scriptName])
  );
}

function expandCommand(command, namespace, packages, stack) {
  const alias = /^npm run ([A-Za-z0-9:_-]+)$/.exec(command);
  if (alias) return expandScript(packages[namespace], alias[1], namespace, packages, stack);

  if (namespace === "root" && command === "npm test --prefix chat-worker") {
    return expandScript(packages["chat-worker"], "test", "chat-worker", packages, stack);
  }

  if (
    /^node(?: --test(?: [A-Za-z0-9_./:-]+)*)?$/.test(command) ||
    /^node [A-Za-z0-9_./-]+(?: [A-Za-z0-9_./:-]+)*$/.test(command) ||
    /^node scripts\/[A-Za-z0-9_./-]+(?: [A-Za-z0-9_./:-]+)*$/.test(command) ||
    /^node tests\/[A-Za-z0-9_./-]+(?: [A-Za-z0-9_./:-]+)*$/.test(command) ||
    command === "playwright test" ||
    command === "git diff --check"
  ) {
    return [namespace + "::" + command.replace(/\s+/g, " ").trim()];
  }

  if (command === "npm ci" || command === "npm ci --prefix chat-worker" ||
      command === "npx playwright install --with-deps chromium firefox webkit" ||
      command === "bash scripts/setup-browser-env.sh --check") {
    return ["setup::" + command];
  }

  if (command === "npm audit --prefix chat-worker --audit-level=high" ||
      command === "npx wrangler deploy --dry-run") {
    return ["setup::" + command];
  }

  if (command.startsWith("npm run ") || command.startsWith("npm test") ||
      command.startsWith("node ") || command.startsWith("npx ") ||
      command.startsWith("bash ") || command.startsWith("playwright ")) {
    throw new Error("unrecognized or unsupported command: " + command);
  }
  throw new Error("unrecognized command syntax: " + command);
}

function parseWorkflowJob(workflow, jobName, options = {}) {
  if (workflow.includes("\t")) throw new Error("workflow contains unsupported tab indentation");
  const lines = workflow.split(/\r?\n/);
  const jobHeader = "  " + jobName + ":";
  const start = lines.findIndex((line) => line.trimEnd() === jobHeader);
  if (start < 0) throw new Error("missing workflow job: " + jobName);
  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^  [A-Za-z0-9_-]+:\s*$/.test(lines[index])) {
      end = index;
      break;
    }
  }
  const block = lines.slice(start, end);
  const stepsOffset = block.findIndex((line) => /^    steps:\s*$/.test(line));
  if (stepsOffset < 0) throw new Error(jobName + " job has no steps list");
  if (block.slice(1, stepsOffset).some((line) => /^    continue-on-error\s*:/i.test(line))) {
    throw new Error(jobName + " job can continue after a failed step");
  }
  if (block.slice(1, stepsOffset).some((line) => /^    if\s*:/.test(line))) {
    throw new Error(jobName + " job is conditional");
  }

  const commentedStep = block.find((line) => /^ {6}#\s*-\s*(?:run|name)\s*:/.test(line));
  if (commentedStep) throw new Error(jobName + " job contains a commented-out step");

  const stepLines = block.slice(stepsOffset + 1);
  const starts = [];
  for (let index = 0; index < stepLines.length; index += 1) {
    if (/^ {6}-\s+/.test(stepLines[index])) starts.push(index);
  }
  if (starts.length === 0) throw new Error(jobName + " job has no executable steps");

  const steps = [];
  for (let item = 0; item < starts.length; item += 1) {
    const from = starts[item];
    const to = starts[item + 1] ?? stepLines.length;
    const step = stepLines.slice(from, to);
    const runMatches = [];
    const firstRun = /^ {6}-\s+run:\s*(.*)$/.exec(step[0]);
    if (firstRun) runMatches.push(firstRun[1]);
    for (const line of step.slice(1)) {
      const runMatch = /^ {8}run:\s*(.*)$/.exec(line);
      if (runMatch) runMatches.push(runMatch[1]);
    }
    if (runMatches.length > 1) throw new Error(jobName + " step has multiple run commands");
    if (runMatches.length === 0) {
      steps.push({ command: null, conditional: false, continueOnError: false, multiline: false });
      continue;
    }
    const commandText = runMatches[0].trim();
    const multiline = commandText === "|" || commandText === ">" ||
      commandText.startsWith("|-") || commandText.startsWith(">-");
    if (options.rejectMultiline && multiline) {
      throw new Error(jobName + " job contains an unsupported multiline run step");
    }
    if (commandText.includes("#")) throw new Error(jobName + " run command contains a comment");
    const conditional = step.some((line) => /^ {8}if\s*:/.test(line) || /^ {6}-\s+if\s*:/.test(line));
    const continueOnError = step.some((line) => /^ {8}continue-on-error\s*:/i.test(line));
    steps.push({ command: multiline ? null : commandText, conditional, continueOnError, multiline });
  }
  return steps;
}

function requirePagesTestRunsRealBuild(source) {
  const invocation = /spawnSync\(\s*process\.execPath\s*,\s*\[\s*path\.join\(root\s*,\s*["']scripts\/build-pages\.mjs["']\s*\)\s*\]/;
  const match = invocation.exec(source);
  if (!match) throw new Error("public-output test does not spawn the actual scripts/build-pages.mjs");
  const resultAssertion = source.indexOf("assert.equal(result.status, 0", match.index);
  if (resultAssertion < 0 || resultAssertion - match.index > 1200) {
    throw new Error("public-output test does not assert the actual Pages build succeeds");
  }
}

function validateCoverage(input) {
  try {
    const packages = { root: input.package, "chat-worker": input.workerPackage };
    const verify = expandScript(input.package, "verify", "root", packages);
    const verifyBrowser = expandScript(input.package, "verify:browser", "root", packages);
    const newScript = input.package.scripts?.["test:site-audit-verification"];
    const expectedNewScript = "node --test tests/site-audit-regression.test.mjs tests/verification-coverage.test.mjs";
    if (newScript !== expectedNewScript) {
      throw new Error("test:site-audit-verification must run both real Node test files with the pinned built-in test runner");
    }

    const technicalLines = input.technicalWorkflow.split(/\r?\n/);
    if (!/^on:\s*$/m.test(input.technicalWorkflow) ||
        !/^  pull_request:\s*$/m.test(input.technicalWorkflow) ||
        !/^  push:\s*$/m.test(input.technicalWorkflow) ||
        !/^    branches:\s*\[main\]\s*$/m.test(input.technicalWorkflow)) {
      throw new Error("Technical SEO workflow is not active for pull requests and main pushes");
    }

    const auditSteps = parseWorkflowJob(input.technicalWorkflow, "audit", { rejectMultiline: true });
    for (const step of auditSteps) {
      if (step.command !== null && (step.conditional || step.continueOnError)) {
        throw new Error("audit job has a conditional or error-masking run step");
      }
      if (step.command !== null && /(?:\|\||\||;|#)/.test(step.command)) {
        throw new Error("audit job has shell syntax that can mask command failure");
      }
    }
    const auditRawCommands = auditSteps.filter((step) => step.command !== null).map((step) => step.command);
    const auditLeaves = auditRawCommands.flatMap((command) =>
      expandCommand(command, "root", packages, [])
    );
    const auditSet = new Set(auditLeaves);

    const requiredRaw = [
      "npm run test:pages-output",
      "npm run test:site-audit-verification",
      "npm run test:browser",
      "npm run audit:performance-budget"
    ];
    for (const command of requiredRaw) {
      if (!auditRawCommands.includes(command)) {
        throw new Error("audit job is missing the exact required alias: " + command);
      }
    }

    const generateIndex = auditRawCommands.indexOf("node scripts/generate-seo.mjs");
    const siteAuditIndex = auditRawCommands.indexOf("node scripts/audit-site.mjs");
    const newTestIndex = auditRawCommands.indexOf("npm run test:site-audit-verification");
    const browserSetupIndex = auditRawCommands.indexOf("bash scripts/setup-browser-env.sh --check");
    const browserIndex = auditRawCommands.indexOf("npm run test:browser");
    const performanceIndex = auditRawCommands.indexOf("npm run audit:performance-budget");
    if (generateIndex < 0 || siteAuditIndex <= generateIndex || newTestIndex <= siteAuditIndex) {
      throw new Error("generation, actual site audit, and regression suite are not unconditionally ordered");
    }
    if (browserSetupIndex < 0 || browserIndex <= browserSetupIndex || performanceIndex <= browserIndex) {
      throw new Error("browser setup, browser verification, and performance alias are not ordered");
    }

    // Coverage means each local verify leaf is present in the active audit job,
    // not that CI is exhaustive or runs the whole local chain in the same order.
    // The local Pages build maps through the real pages-public-output test, and
    // audit-test-floor maps to protected-paths.yml's separate floor job.
    const localVerifyCommands = new Set(verify);
    const pagesTestLeaf = "root::node --test tests/pages-public-output.test.mjs";
    if (!auditSet.has(pagesTestLeaf)) throw new Error("CI does not run the real public-output test alias");
    requirePagesTestRunsRealBuild(input.pagesOutputTest);

    const protectedSteps = parseWorkflowJob(input.protectedWorkflow, "floor");
    const protectedCommands = protectedSteps.filter((step) => step.command !== null);
    const floorCommand = "node scripts/audit-test-floor.mjs";
    if (!protectedCommands.some((step) => step.command === floorCommand &&
        !step.conditional && !step.continueOnError && !step.multiline)) {
      throw new Error("separate protected-paths floor job does not run the exact test-floor command");
    }

    for (const command of localVerifyCommands) {
      if (command === "root::node scripts/build-pages.mjs") continue;
      if (command === "root::node scripts/audit-test-floor.mjs") continue;
      if (!auditSet.has(command)) {
        throw new Error("verify command is not covered by the active audit job: " + command);
      }
    }

    if (!localVerifyCommands.has("root::node scripts/build-pages.mjs") ||
        !auditSet.has(pagesTestLeaf)) {
      throw new Error("Pages build coverage mapping is incomplete");
    }
    if (!verifyBrowser.includes("root::playwright test") ||
        !verifyBrowser.includes("root::git diff --check") ||
        !auditSet.has("root::playwright test")) {
      throw new Error("verify:browser coverage is incomplete or its local-only diff check changed");
    }
    // Browser verification also keeps the intentional local diff check,
    // while Pages build and the protected floor map to their dedicated CI tests/jobs.
    const browserLocalOnly = new Set([
      "root::git diff --check",
      "root::node scripts/build-pages.mjs",
      "root::node scripts/audit-test-floor.mjs"
    ]);
    for (const command of verifyBrowser) {
      if (!browserLocalOnly.has(command) && !auditSet.has(command)) {
        throw new Error("verify:browser command is not covered by the active audit job: " + command);
      }
    }
    return [];
  } catch (error) {
    return [error.message];
  }
}

test("real package aliases and active CI cover the verification chain", () => {
  const issues = validateCoverage(readInputs());
  assert.deepEqual(issues, []);
});

test("coverage guard rejects omitted, substituted, commented, conditional, masked, or reordered steps", () => {
  const original = readInputs();
  const exactInvocation = "      - run: npm run test:site-audit-verification";
  assert.ok(original.technicalWorkflow.includes(exactInvocation));

  const cases = [
    ["omission", { technicalWorkflow: original.technicalWorkflow.replace(exactInvocation + "\n", "") }],
    ["substitution", { technicalWorkflow: original.technicalWorkflow.replace(exactInvocation, "      - run: npm run test:ai-referral") }],
    ["commented-out command", { technicalWorkflow: original.technicalWorkflow.replace(exactInvocation, "      # - run: npm run test:site-audit-verification") }],
    ["conditional masking", { technicalWorkflow: original.technicalWorkflow.replace(exactInvocation, exactInvocation + "\n        if: github.event.pull_request.draft == false") }],
    ["continue-on-error masking", { technicalWorkflow: original.technicalWorkflow.replace(exactInvocation, exactInvocation + "\n        continue-on-error: ${{ github.event.pull_request.draft }}") }],
    ["error masking", { technicalWorkflow: original.technicalWorkflow.replace(exactInvocation, exactInvocation + " || true") }],
    ["generation order", { technicalWorkflow: original.technicalWorkflow.replace(
      "      - run: node scripts/generate-seo.mjs",
      "      - run: __REORDER_GENERATE__"
    ).replace(
      "      - run: node scripts/audit-site.mjs",
      "      - run: node scripts/generate-seo.mjs"
    ).replace("      - run: __REORDER_GENERATE__", "      - run: node scripts/audit-site.mjs") }]
  ];

  for (const [name, overrides] of cases) {
    const issues = validateCoverage(readInputs(overrides));
    assert.notDeepEqual(issues, [], "guard must reject " + name);
  }
});

test("coverage guard rejects new local verification commands without active CI mapping", () => {
  const original = readInputs();
  const mutated = structuredClone(original.package);
  mutated.scripts.verify += " && node scripts/unmapped-verification-command.mjs";
  const issues = validateCoverage({ ...original, package: mutated });
  assert.ok(issues.some((message) => message.includes("not covered by the active audit job")),
    issues.join("\n"));
});

test("coverage guard rejects new browser verification commands without active CI mapping", () => {
  const original = readInputs();
  const mutated = structuredClone(original.package);
  mutated.scripts["verify:browser"] += " && node scripts/unmapped-browser-verification.mjs";
  const issues = validateCoverage({ ...original, package: mutated });
  assert.ok(issues.some((message) => message.includes("verify:browser command is not covered by the active audit job")),
    issues.join("\n"));
});

test("coverage guard rejects audit job-level continue-on-error", () => {
  const original = readInputs();
  const mutated = original.technicalWorkflow.replace("  audit:\n", "  audit:\n    continue-on-error: true\n");
  assert.notDeepEqual(validateCoverage({ ...original, technicalWorkflow: mutated }), []);
});

test("coverage guard rejects floor job-level continue-on-error", () => {
  const original = readInputs();
  const mutated = original.protectedWorkflow.replace("  floor:\n", "  floor:\n    continue-on-error: true\n");
  assert.notDeepEqual(validateCoverage({ ...original, protectedWorkflow: mutated }), []);
});

test("coverage guard rejects audit commands that can be skipped or fail open", () => {
  const original = readInputs();
  const base = "      - run: node scripts/audit-site.mjs";
  const conditional = original.technicalWorkflow.replace(base, base + "\n        if: always()");
  const masked = original.technicalWorkflow.replace(base, base + " || true");
  assert.notDeepEqual(validateCoverage({ ...original, technicalWorkflow: conditional }), []);
  assert.notDeepEqual(validateCoverage({ ...original, technicalWorkflow: masked }), []);
});

// git diff --check is deliberately local-only and is not treated as a CI command.


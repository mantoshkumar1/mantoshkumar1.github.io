import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const MAX_INPUT_BYTES = 64 * 1024;
const rendererPath = fileURLToPath(new URL("../scripts/render-search-report.mjs", import.meta.url));
const { renderSearchReport } = await import(pathToFileURL(rendererPath));

function input() {
  return {
    schemaVersion: 1,
    window: {
      start: "2026-01-01T00:00:00Z",
      end: "2026-01-02T00:00:00Z"
    },
    asOf: "2026-01-03T00:00:00Z",
    providers: {
      google: {
        state: "healthy",
        performance: {
          window: {
            start: "2026-01-01T00:00:00Z",
            end: "2026-01-02T00:00:00Z"
          },
          clicks: 0
        }
      },
      bing: { state: "insufficient-data" }
    }
  };
}

function runCli(stdin) {
  return spawnSync(process.execPath, [rendererPath], {
    input: stdin,
    encoding: "utf8"
  });
}

function assertCliError(stdin, code) {
  const result = runCli(stdin);
  assert.equal(result.status, 2);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr, "Search report rejected: " + code + "." + String.fromCharCode(10));
  return result;
}

test("renders deterministic provenance, availability, zero, and no-delivery statements without mutating input", () => {
  const value = input();
  const before = structuredClone(value);
  const report = renderSearchReport(value);
  assert.equal(renderSearchReport(value), report);

  assert.match(report, /Weekly search report/);
  assert.match(report, /supplied normalized input; not independently verified provider observations/);
  assert.match(report, /Google Search Console: healthy/);
  assert.match(report, /Clicks: 0/);
  assert.match(report, /Impressions: unavailable \(not supplied\)/);
  assert.match(report, /Bing Webmaster: insufficient-data/);
  assert.match(report, /Email delivery: not implemented; nothing was sent\./);
  assert.deepEqual(value, before);
});

test("prints supplied positive values and each provider window independently", () => {
  const value = input();
  value.window = {
    start: "2026-01-01T00:00:00Z",
    end: "2026-01-04T00:00:00Z"
  };
  value.asOf = "2026-01-05T00:00:00Z";
  value.providers.google.performance = {
    window: {
      start: "2026-01-01T00:00:00Z",
      end: "2026-01-02T00:00:00Z"
    },
    clicks: 7,
    impressions: 23
  };
  value.providers.bing = {
    state: "healthy",
    performance: {
      window: {
        start: "2026-01-02T00:00:00Z",
        end: "2026-01-03T00:00:00Z"
      },
      clicks: 2,
      impressions: 11
    }
  };

  const report = renderSearchReport(value);
  assert.match(report, /Performance window \(UTC\): 2026-01-01T00:00:00Z to 2026-01-02T00:00:00Z/);
  assert.match(report, /Performance window \(UTC\): 2026-01-02T00:00:00Z to 2026-01-03T00:00:00Z/);
  assert.match(report, /Clicks: 7/);
  assert.match(report, /Impressions: 23/);
  assert.match(report, /Clicks: 2/);
  assert.match(report, /Impressions: 11/);
});

test("accepts each provider state only with its current data rules", () => {
  for (const provider of [
    { state: "healthy", sitemap: { status: "success", submittedUrlCount: 0 } },
    { state: "insufficient-data" },
    { state: "insufficient-data", performance: {
      window: { start: "2026-01-01T00:00:00Z", end: "2026-01-02T00:00:00Z" },
      impressions: 0
    } },
    { state: "expired-access" },
    { state: "fetch-failure" }
  ]) {
    const value = input();
    value.providers.google = provider;
    assert.doesNotThrow(() => renderSearchReport(value), provider.state);
  }

  for (const provider of [
    { state: "healthy" },
    { state: "expired-access", sitemap: { status: "success" } },
    { state: "fetch-failure", performance: {
      window: { start: "2026-01-01T00:00:00Z", end: "2026-01-02T00:00:00Z" },
      clicks: 1
    } }
  ]) {
    const value = input();
    value.providers.google = provider;
    assert.throws(() => renderSearchReport(value));
  }
});

test("rejects unknown keys, missing required fields, malformed records, and unsupported enums", () => {
  const cases = [
    (value) => { value.extra = true; },
    (value) => { delete value.providers.bing; },
    (value) => { value.providers.google.state = "unknown"; },
    (value) => { value.providers.google.extra = "sensitive-looking"; },
    (value) => { value.providers.google.performance.extra = true; },
    (value) => { value.providers.google.performance.window.end = undefined; },
    (value) => { value.providers.google.sitemap = { status: "unknown" }; }
  ];

  for (const change of cases) {
    const value = input();
    change(value);
    assert.throws(() => renderSearchReport(value));
  }

  for (const candidate of [
    null,
    [],
    { ...input(), schemaVersion: 2 },
    { ...input(), schemaVersion: "1" },
    { ...input(), asOf: undefined },
    { ...input(), providers: undefined },
    { ...input(), window: null },
    { ...input(), window: [] },
    { ...input(), providers: null },
    { ...input(), providers: [] },
    {
      ...input(),
      providers: { ...input().providers, google: null }
    },
    {
      ...input(),
      providers: { ...input().providers, google: [] }
    },
    {
      ...input(),
      providers: {
        ...input().providers,
        google: { state: "healthy", performance: null }
      }
    },
    {
      ...input(),
      providers: {
        ...input().providers,
        google: { state: "healthy", performance: [] }
      }
    },
    {
      ...input(),
      providers: {
        ...input().providers,
        google: {
          state: "healthy",
          performance: { window: null, clicks: 1 }
        }
      }
    },
    {
      ...input(),
      providers: {
        ...input().providers,
        google: {
          state: "healthy",
          performance: { window: [], clicks: 1 }
        }
      }
    },
    {
      ...input(),
      providers: {
        ...input().providers,
        google: {}
      }
    }
  ]) {
    assert.throws(() => renderSearchReport(candidate));
  }

  const unknownProvidersKey = input();
  unknownProvidersKey.providers.extra = {};
  assert.throws(() => renderSearchReport(unknownProvidersKey));

  for (const key of ["schemaVersion", "window", "asOf", "providers"]) {
    const missingRequiredKey = input();
    delete missingRequiredKey[key];
    assert.throws(() => renderSearchReport(missingRequiredKey));
  }
});

test("requires real canonical UTC instants and ordered nonempty windows", () => {
  for (const invalidInstant of [
    "2026-01-01",
    "2026-01-01T00:00:00+00:00",
    "2026-01-01T00:00:00",
    "2025-02-29T00:00:00Z",
    "2026-02-30T00:00:00Z"
  ]) {
    const value = input();
    value.window.start = invalidInstant;
    assert.throws(() => renderSearchReport(value));
  }

  const leapDay = input();
  leapDay.window = {
    start: "2024-02-29T00:00:00Z",
    end: "2024-03-01T00:00:00Z"
  };
  leapDay.asOf = "2024-03-02T00:00:00Z";
  leapDay.providers.google.performance.window = { ...leapDay.window };
  assert.doesNotThrow(() => renderSearchReport(leapDay));

  for (const [start, end, asOf] of [
    ["2026-01-02T00:00:00Z", "2026-01-02T00:00:00Z", "2026-01-03T00:00:00Z"],
    ["2026-01-03T00:00:00Z", "2026-01-02T00:00:00Z", "2026-01-04T00:00:00Z"],
    ["2026-01-01T00:00:00Z", "2026-01-04T00:00:00Z", "2026-01-03T00:00:00Z"]
  ]) {
    const value = input();
    value.window = { start, end };
    value.asOf = asOf;
    assert.throws(() => renderSearchReport(value));
  }

  const invalidPerformanceWindow = input();
  invalidPerformanceWindow.providers.google.performance.window.end = "2026-01-04T00:00:00Z";
  assert.throws(() => renderSearchReport(invalidPerformanceWindow));
});

test("accepts only nonnegative safe integer counts", () => {
  const maximum = input();
  maximum.providers.google.sitemap = {
    status: "success",
    submittedUrlCount: Number.MAX_SAFE_INTEGER
  };
  assert.doesNotThrow(() => renderSearchReport(maximum));

  for (const invalidCount of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1, Number.NaN, "1"]) {
    const value = input();
    value.providers.google.performance.clicks = invalidCount;
    assert.throws(() => renderSearchReport(value));
  }
});

test("enforces sitemap status and reported-error count consistency", () => {
  for (const sitemap of [
    { status: "success", submittedUrlCount: 0, reportedErrorCount: 0 },
    { status: "pending" },
    { status: "reported-errors", reportedErrorCount: 1 }
  ]) {
    const value = input();
    value.providers.google = { state: "healthy", sitemap };
    assert.doesNotThrow(() => renderSearchReport(value));
  }

  for (const sitemap of [
    { status: "reported-errors" },
    { status: "reported-errors", reportedErrorCount: 0 },
    { status: "success", reportedErrorCount: 1 },
    { status: "pending", reportedErrorCount: 1 }
  ]) {
    const value = input();
    value.providers.google = { state: "healthy", sitemap };
    assert.throws(() => renderSearchReport(value));
  }
});

test("enforces positive checked sample counts, bounded components, and sample-only wording", () => {
  const value = input();
  value.providers.google = {
    state: "healthy",
    inspectionSample: { checked: 3, indexed: 1, notIndexed: 1, unknown: 1 }
  };
  const report = renderSearchReport(value);
  assert.match(report, /3 checked; 1 reported indexed; 1 reported not indexed; 1 unknown/);
  assert.match(report, /This is a sample, not a site-wide index report\./);

  for (const sample of [
    { checked: 0, indexed: 0, notIndexed: 0, unknown: 0 },
    { checked: 2, indexed: 1, notIndexed: 1, unknown: 1 },
    { checked: 2, indexed: 2, notIndexed: 1, unknown: 0 },
    { checked: 1, indexed: 1, notIndexed: 0, unknown: 0, extra: true }
  ]) {
    const invalid = input();
    invalid.providers.google = { state: "healthy", inspectionSample: sample };
    assert.throws(() => renderSearchReport(invalid));
  }
});

test("the real CLI accepts valid JSON and emits only the deterministic report", () => {
  const value = input();
  const result = runCli(JSON.stringify(value));
  assert.equal(result.status, 0);
  assert.equal(result.stdout, renderSearchReport(value));
  assert.equal(result.stderr, "");
});

test("the CLI rejects malformed JSON, schema, count, and window with fixed non-echoing diagnostics", () => {
  const sentinel = "SYNTHETIC-SECRET-SENTINEL-DO-NOT-ECHO";
  const malformed = assertCliError(`{"value":"${sentinel}"`, "invalid_json");
  assert.ok(!malformed.stderr.includes(sentinel));

  const unknown = { ...input(), [sentinel]: sentinel };
  const schema = assertCliError(JSON.stringify(unknown), "invalid_schema");
  assert.ok(!schema.stderr.includes(sentinel));

  const badCount = input();
  badCount.providers.google.performance.clicks = -1;
  assertCliError(JSON.stringify(badCount), "invalid_count");

  const badWindow = input();
  badWindow.window.end = "2026-01-01T00:00:00Z";
  assertCliError(JSON.stringify(badWindow), "invalid_utc_window");

  const badInstant = input();
  badInstant.asOf = "2026-01-03";
  assertCliError(JSON.stringify(badInstant), "invalid_utc_instant");

  const badProviderState = input();
  badProviderState.providers.google.state = "unknown-state";
  assertCliError(JSON.stringify(badProviderState), "invalid_provider_state");

  const badSitemapState = input();
  badSitemapState.providers.google.sitemap = { status: "unknown-status" };
  assertCliError(JSON.stringify(badSitemapState), "invalid_sitemap_state");

  const unsupportedSchema = input();
  unsupportedSchema.schemaVersion = 2;
  assertCliError(JSON.stringify(unsupportedSchema), "unsupported_schema");
});

test("CLI enforces the 64 KiB input limit in UTF-8 bytes", () => {
  const validJson = JSON.stringify(input());
  const exactBytes = validJson + " ".repeat(MAX_INPUT_BYTES - Buffer.byteLength(validJson));
  assert.equal(Buffer.byteLength(exactBytes), MAX_INPUT_BYTES);
  const accepted = runCli(exactBytes);
  assert.equal(accepted.status, 0);
  assert.equal(accepted.stderr, "");
  assert.equal(accepted.stdout, renderSearchReport(input()));

  assertCliError(exactBytes + " ", "input_too_large");

  const unicodeJson = JSON.stringify({ ...input(), "é": "synthetic" });
  const oversizedUtf8 = unicodeJson + " ".repeat(MAX_INPUT_BYTES - unicodeJson.length);
  assert.equal(oversizedUtf8.length, MAX_INPUT_BYTES);
  assert.ok(Buffer.byteLength(oversizedUtf8) > MAX_INPUT_BYTES);
  assertCliError(oversizedUtf8, "input_too_large");
});

test("importing the actual module has no observable process output", () => {
  const result = spawnSync(
    process.execPath,
    ["--input-type=module", "-e", `await import(${JSON.stringify(pathToFileURL(rendererPath).href)});`],
    { encoding: "utf8" }
  );
  assert.equal(result.status, 0);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr, "");
});
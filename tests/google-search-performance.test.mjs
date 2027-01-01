import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { normalizeGoogleSearchPerformance as normalize } from "../scripts/normalize-google-search-performance.mjs";
import { renderSearchReport } from "../scripts/render-search-report.mjs";

const window = { start: "2026-11-01T07:00:00Z", end: "2026-12-01T08:00:00Z" };

function sample() {
  return {
    schemaVersion: 1, asOf: window.end, outcome: "response",
    request: {
      startDate: "2026-11-01", endDate: "2026-11-30", type: "web", scope: "overall",
      dimensions: [], dimensionFilterGroups: [], startRow: 0, dataState: "final", aggregationType: "byProperty"
    },
    response: {
      responseAggregationType: "byProperty",
      rows: [{ keys: [], clicks: 12, impressions: 340, ctr: 0.035, position: 8.2 }]
    }
  };
}

function rejects(input, code) {
  assert.throws(() => normalize(input), { name: "InputError", code, message: code });
}

test("one property aggregate drops derived metrics and keeps the actual window", () => {
  const input = sample();
  assert.deepEqual(normalize(input), { state: "healthy", performance: { window, clicks: 12, impressions: 340 } });
  assert.deepEqual(input, sample());
});

test("explicit zeros and partial counts survive while absent and empty rows carry no counts", () => {
  const input = sample();
  for (const row of [{ clicks: 0, impressions: 0 }, { clicks: 0 }, { impressions: 7 }]) {
    input.response.rows = [row];
    assert.deepEqual(normalize(input), { state: "healthy", performance: { window, ...row } });
  }
  input.response.rows = [];
  assert.deepEqual(normalize(input), { state: "insufficient-data" });
  delete input.response.rows;
  assert.deepEqual(normalize(input), { state: "insufficient-data" });
});

test("non-response outcomes require an absent response and return only a fixed state", () => {
  for (const outcome of ["unavailable", "fetch-failure", "expired-access"]) {
    const input = { ...sample(), outcome };
    rejects(input, "unexpected_response");
    input.response = undefined;
    rejects(input, "unexpected_response");
    delete input.response;
    assert.deepEqual(normalize(input), { state: outcome === "unavailable" ? "insufficient-data" : outcome });
  }
  rejects({ ...sample(), outcome: "private failure message" }, "unsupported_outcome");
  const input = sample();
  delete input.response;
  rejects(input, "missing_response");
});

test("accepts only the complete unfiltered final web property request", () => {
  const bad = { type: "image", scope: "page", dimensions: ["query"], dimensionFilterGroups: [{}],
    dataState: "all", startRow: 1, aggregationType: "auto" };
  for (const [key, value] of Object.entries(bad)) {
    const input = sample();
    input.request[key] = value;
    rejects(input, "unsupported_request");
    delete input.request[key];
    rejects(input, "invalid_request");
  }
  const extra = sample();
  extra.request.rowLimit = 10;
  rejects(extra, "invalid_request");
  rejects({ ...sample(), schemaVersion: 2 }, "unsupported_schema");
});

test("rejects changed aggregation, dimensions, malformed rows and multiple rows", () => {
  const input = sample();
  input.response.responseAggregationType = "byPage";
  rejects(input, "wrong_aggregation");
  for (const [rows, code] of [
    [[{ keys: ["private"], clicks: 9 }], "dimensioned_response"],
    [[{ clicks: 1 }, { clicks: 2 }], "multiple_rows"],
    [[{ position: 2 }], "missing_metrics"], [null, "invalid_response"], [[null], "invalid_response"]
  ]) {
    const fixture = sample();
    fixture.response.rows = rows;
    rejects(fixture, code);
  }
});

test("counts, optional metrics and sensitive extras fail with fixed diagnostics", () => {
  for (const key of ["clicks", "impressions", "position", "ctr"]) {
    const count = ["clicks", "impressions"].includes(key);
    for (const value of [-1, "2", null, Infinity, NaN, ...(count ? [1.25, 2 ** 53] : key === "ctr" ? [1.2] : [])]) {
      const input = sample();
      input.response.rows[0][key] = value;
      rejects(input, count ? "invalid_count" : "invalid_metric");
    }
  }
  const input = sample();
  input.response.rows[0].query = "sensitive synthetic text";
  rejects(input, "invalid_response");
  rejects({ ...sample(), apiError: "private detail" }, "invalid_shape");
});

test("Pacific calendar boundaries cover both DST changes, winter, summer and leap day", () => {
  for (const [day, start, end] of [
    ["2026-01-10", "2026-01-10T08:00:00Z", "2026-01-11T08:00:00Z"],
    ["2026-07-01", "2026-07-01T07:00:00Z", "2026-07-02T07:00:00Z"],
    ["2026-03-08", "2026-03-08T08:00:00Z", "2026-03-09T07:00:00Z"],
    ["2026-11-01", "2026-11-01T07:00:00Z", "2026-11-02T08:00:00Z"],
    ["2024-02-29", "2024-02-29T08:00:00Z", "2024-03-01T08:00:00Z"]
  ]) {
    const input = sample();
    input.request.startDate = input.request.endDate = day;
    assert.deepEqual(normalize(input).performance.window, { start, end });
  }
});

test("rejects impossible dates, reversed intervals, noncanonical timestamps and future boundaries", () => {
  const input = sample();
  input.request.startDate = "2026-02-30";
  rejects(input, "invalid_date");
  input.request.startDate = "2026-12-01";
  rejects(input, "invalid_period");
  for (const asOf of ["2026-12-01T08:00:00+00:00", "2026-12-01T24:00:00Z", "2026-02-30T08:00:00Z"]) {
    rejects({ ...sample(), asOf }, "invalid_as_of");
  }
  rejects({ ...sample(), asOf: "2026-12-01T07:59:59Z" }, "window_after_as_of");
});

test("renderer accepts the provider beside unavailable Bing and retains provenance", () => {
  const report = renderSearchReport({
    schemaVersion: 1, window, asOf: window.end,
    providers: { google: normalize(sample()), bing: { state: "insufficient-data" } }
  });
  for (const phrase of ["Google Search Console: healthy", "Clicks: 12", "Impressions: 340",
    "Bing Webmaster: insufficient-data", "unavailable (not supplied)", "supplied normalized input"]) {
    assert.ok(report.includes(phrase), phrase);
  }
});

test("import exits successfully with empty stdout and stderr", () => {
  const url = new URL("../scripts/normalize-google-search-performance.mjs", import.meta.url);
  const child = spawnSync(process.execPath, ["--input-type=module", "-e", "import " + JSON.stringify(url.href)],
    { encoding: "utf8" });
  assert.equal(child.status, 0);
  assert.equal(child.stdout, "");
  assert.equal(child.stderr, "");
});

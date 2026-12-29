import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const MAX_INPUT_BYTES = 64 * 1024;
const MAX_COUNT = Number.MAX_SAFE_INTEGER;
const PROVIDER_STATES = new Set(["healthy", "insufficient-data", "expired-access", "fetch-failure"]);
const SITEMAP_STATES = new Set(["success", "pending", "reported-errors"]);

class InputError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

function invalid(code = "invalid_schema") {
  throw new InputError(code);
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function checkKeys(value, required, optional = []) {
  if (!isRecord(value)) invalid();
  const allowed = new Set([...required, ...optional]);
  const keys = Object.keys(value);
  if (required.some((key) => !Object.hasOwn(value, key)) || keys.some((key) => !allowed.has(key))) {
    invalid();
  }
}

function checkCount(value) {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_COUNT) invalid("invalid_count");
}

function parseUtcInstant(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)) {
    invalid("invalid_utc_instant");
  }
  const milliseconds = Date.parse(value);
  if (!Number.isFinite(milliseconds) || new Date(milliseconds).toISOString() !== value.replace(/Z$/, ".000Z")) {
    invalid("invalid_utc_instant");
  }
  return milliseconds;
}

function validateWindow(window, asOf) {
  checkKeys(window, ["start", "end"]);
  const start = parseUtcInstant(window.start);
  const end = parseUtcInstant(window.end);
  if (start >= end || end > asOf) invalid("invalid_utc_window");
}

function validateProvider(provider, asOf) {
  checkKeys(provider, ["state"], ["performance", "sitemap", "inspectionSample"]);
  if (!PROVIDER_STATES.has(provider.state)) invalid("invalid_provider_state");

  let hasData = false;
  if (Object.hasOwn(provider, "performance")) {
    const performance = provider.performance;
    checkKeys(performance, ["window"], ["clicks", "impressions"]);
    validateWindow(performance.window, asOf);
    const metrics = ["clicks", "impressions"].filter((key) => Object.hasOwn(performance, key));
    if (metrics.length === 0) invalid();
    for (const key of metrics) checkCount(performance[key]);
    hasData = true;
  }

  if (Object.hasOwn(provider, "sitemap")) {
    const sitemap = provider.sitemap;
    checkKeys(sitemap, ["status"], ["submittedUrlCount", "reportedErrorCount"]);
    if (!SITEMAP_STATES.has(sitemap.status)) invalid("invalid_sitemap_state");
    if (Object.hasOwn(sitemap, "submittedUrlCount")) checkCount(sitemap.submittedUrlCount);
    if (Object.hasOwn(sitemap, "reportedErrorCount")) checkCount(sitemap.reportedErrorCount);
    if (sitemap.status === "reported-errors" &&
        (!Object.hasOwn(sitemap, "reportedErrorCount") || sitemap.reportedErrorCount < 1)) invalid();
    if (sitemap.status !== "reported-errors" && sitemap.reportedErrorCount > 0) invalid();
    hasData = true;
  }

  if (Object.hasOwn(provider, "inspectionSample")) {
    const sample = provider.inspectionSample;
    checkKeys(sample, ["checked", "indexed", "notIndexed", "unknown"]);
    for (const key of ["checked", "indexed", "notIndexed", "unknown"]) checkCount(sample[key]);
    if (sample.checked < 1 || sample.indexed > sample.checked ||
        sample.notIndexed > sample.checked - sample.indexed ||
        sample.unknown !== sample.checked - sample.indexed - sample.notIndexed) invalid();
    hasData = true;
  }

  if ((provider.state === "expired-access" || provider.state === "fetch-failure") && hasData) invalid();
  if (provider.state === "healthy" && !hasData) invalid();
}

function validateInput(input) {
  checkKeys(input, ["schemaVersion", "window", "asOf", "providers"]);
  if (input.schemaVersion !== 1) invalid("unsupported_schema");
  checkKeys(input.window, ["start", "end"]);
  const asOf = parseUtcInstant(input.asOf);
  validateWindow(input.window, asOf);

  checkKeys(input.providers, ["google", "bing"]);
  validateProvider(input.providers.google, asOf);
  validateProvider(input.providers.bing, asOf);
}

function formatProvider(name, provider) {
  const lines = [`${name}: ${provider.state}`];
  const performance = provider.performance;
  if (performance) {
    lines.push(`  Performance window (UTC): ${performance.window.start} to ${performance.window.end}`);
    lines.push(`  Clicks: ${Object.hasOwn(performance, "clicks") ? performance.clicks : "unavailable (not supplied)"}`);
    lines.push(`  Impressions: ${Object.hasOwn(performance, "impressions") ? performance.impressions : "unavailable (not supplied)"}`);
  } else {
    lines.push("  Clicks: unavailable (not supplied)");
    lines.push("  Impressions: unavailable (not supplied)");
  }

  if (provider.sitemap) {
    const sitemap = provider.sitemap;
    const details = [`provider-reported status ${sitemap.status}`];
    if (Object.hasOwn(sitemap, "submittedUrlCount")) details.push(`submitted URL count ${sitemap.submittedUrlCount}`);
    if (Object.hasOwn(sitemap, "reportedErrorCount")) details.push(`reported error count ${sitemap.reportedErrorCount}`);
    lines.push(`  Sitemap: ${details.join("; ")}`);
  } else {
    lines.push("  Sitemap: unavailable (not supplied)");
  }

  if (provider.inspectionSample) {
    const sample = provider.inspectionSample;
    lines.push(`  URL inspection sample: ${sample.checked} checked; ${sample.indexed} reported indexed; ${sample.notIndexed} reported not indexed; ${sample.unknown} unknown.`);
    lines.push("  This is a sample, not a site-wide index report.");
  } else {
    lines.push("  URL inspection sample: unavailable (not supplied)");
  }
  return lines;
}

/** Render a deterministic plain-text report from a validated normalized summary. */
export function renderSearchReport(input) {
  validateInput(input);
  return [
    "Weekly search report",
    "Data provenance: supplied normalized input; not independently verified provider observations.",
    `Reporting window (UTC): ${input.window.start} to ${input.window.end}`,
    `Input as of (UTC): ${input.asOf}`,
    "",
    ...formatProvider("Google Search Console", input.providers.google),
    "",
    ...formatProvider("Bing Webmaster", input.providers.bing),
    "",
    "Email delivery: not implemented; nothing was sent.",
    ""
  ].join("\n");
}

async function readBoundedStdin() {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of process.stdin) {
    bytes += chunk.length;
    if (bytes > MAX_INPUT_BYTES) invalid("input_too_large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, bytes).toString("utf8");
}

async function runCli() {
  try {
    const text = await readBoundedStdin();
    let input;
    try {
      input = JSON.parse(text);
    } catch {
      invalid("invalid_json");
    }
    process.stdout.write(renderSearchReport(input));
  } catch (error) {
    const code = error instanceof InputError ? error.code : "render_failure";
    process.stderr.write(`Search report rejected: ${code}.\n`);
    process.exitCode = 2;
  }
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : null;
if (invokedPath === import.meta.url) await runCli();

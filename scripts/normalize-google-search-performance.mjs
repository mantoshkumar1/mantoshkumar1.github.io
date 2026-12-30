// Offline adapter for a single declared Search Analytics property aggregate.
const pacific = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit",
  day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  hourCycle: "h23"
});

function reject(code) {
  throw Object.assign(new Error(code), { name: "InputError", code });
}

function shape(record, required, optional, code) {
  if (!record || typeof record !== "object" || Object.getPrototypeOf(record) !== Object.prototype ||
      required.some(key => !Object.hasOwn(record, key)) ||
      Object.keys(record).some(key => !required.includes(key) && !optional.includes(key))) {
    reject(code);
  }
}

function instant(value, dateOnly = false) {
  const pattern = dateOnly ? /^\d{4}-\d\d-\d\d$/ : /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;
  const code = dateOnly ? "invalid_date" : "invalid_as_of";
  if (typeof value !== "string" || !pattern.test(value)) reject(code);
  const iso = dateOnly ? value + "T00:00:00Z" : value;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms) || utc(ms) !== iso) reject(code);
  return ms;
}

function utc(ms) {
  return new Date(ms).toISOString().replace(".000Z", "Z");
}

// Use UTC calendar arithmetic for the date label only. Resolve each boundary
// separately because the offset can change during the reporting day.
function midnight(day) {
  const label = utc(day).slice(0, 10);
  instant(label, true);
  let candidate = day;
  for (let attempt = 0; attempt < 3; attempt++) {
    const parts = Object.fromEntries(pacific.formatToParts(candidate).map(p => [p.type, p.value]));
    const date = [parts.year.padStart(4, "0"), parts.month, parts.day].join("-");
    const time = [parts.hour, parts.minute, parts.second].join(":");
    if (date === label && time === "00:00:00") return candidate;
    // Shift by the wall-clock difference, then verify the offset at the new instant.
    candidate += day - Date.parse(date + "T" + time + "Z");
  }
  reject("invalid_period");
}

const empty = value => Array.isArray(value) && value.length === 0;

function period(request, asOf) {
  const settings = { type: "web", scope: "overall", aggregationType: "byProperty", dataState: "final", startRow: 0 };
  shape(request, ["startDate", "endDate", "dimensions", "dimensionFilterGroups", ...Object.keys(settings)],
    [], "invalid_request");
  const first = instant(request.startDate, true);
  const last = instant(request.endDate, true);
  if (last < first) reject("invalid_period");
  if (!empty(request.dimensions) || !empty(request.dimensionFilterGroups) ||
      Object.entries(settings).some(([key, value]) => request[key] !== value)) reject("unsupported_request");
  const start = midnight(first);
  const end = midnight(last + 86400000);
  if (end <= start) reject("invalid_period");
  if (end > asOf) reject("window_after_as_of");
  return { start: utc(start), end: utc(end) };
}

function counts(row) {
  shape(row, [], ["clicks", "impressions", "keys", "ctr", "position"], "invalid_response");
  if (Object.hasOwn(row, "keys") && !empty(row.keys)) reject("dimensioned_response");
  const result = {};
  for (const name of ["clicks", "impressions"]) {
    if (!Object.hasOwn(row, name)) continue;
    if (!Number.isSafeInteger(row[name]) || row[name] < 0) reject("invalid_count");
    result[name] = row[name];
  }
  if (!Object.keys(result).length) reject("missing_metrics");
  for (const name of ["ctr", "position"]) {
    if (Object.hasOwn(row, name) && (!Number.isFinite(row[name]) || row[name] < 0 ||
        (name === "ctr" && row[name] > 1))) reject("invalid_metric");
  }
  return result;
}

export function normalizeGoogleSearchPerformance(input) {
  shape(input, ["schemaVersion", "asOf", "request", "outcome"], ["response"], "invalid_shape");
  if (input.schemaVersion !== 1) reject("unsupported_schema");
  const window = period(input.request, instant(input.asOf));
  const { outcome } = input;
  if (outcome !== "response") {
    if (!["expired-access", "fetch-failure", "unavailable"].includes(outcome)) reject("unsupported_outcome");
    if (Object.hasOwn(input, "response")) reject("unexpected_response");
    return { state: outcome === "unavailable" ? "insufficient-data" : outcome };
  }
  if (!Object.hasOwn(input, "response")) reject("missing_response");
  shape(input.response, ["responseAggregationType"], ["rows"], "invalid_response");
  if (input.response.responseAggregationType !== "byProperty") reject("wrong_aggregation");
  const { rows } = input.response;
  if (!Object.hasOwn(input.response, "rows") || empty(rows)) return { state: "insufficient-data" };
  if (!Array.isArray(rows)) reject("invalid_response");
  if (rows.length > 1) reject("multiple_rows");
  return { state: "healthy", performance: { window, ...counts(rows[0]) } };
}

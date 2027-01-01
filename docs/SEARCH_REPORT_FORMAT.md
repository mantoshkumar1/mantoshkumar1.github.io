# Offline weekly search report format

This document specifies the small, dependency-free normalized input accepted by `scripts/render-search-report.mjs`. The renderer reads JSON from standard input and writes plain text to standard output. It makes no network requests, reads or writes files, retains data, sends email, or logs input. Importing the module only exports `renderSearchReport(input)` and produces no output.

The report is a deterministic view of **supplied normalized input**, not an independently verified observation from Google or Bing. It is not an operational report until an authorized private collector and delivery path exist. Email delivery is not implemented, and the renderer always says that nothing was sent.

## Schema version 1

The input object has exactly these required top-level keys:

- `schemaVersion`: integer `1`.
- `window`: required `start` and `end` UTC instants, written exactly as `YYYY-MM-DDTHH:mm:ssZ`. The start must be before the end, and the end may not be later than `asOf`.
- `asOf`: the input's UTC as-of instant in the same format. It must not be earlier than the reporting-window end. The renderer displays this supplied value; it does not calculate freshness or a new as-of time.
- `providers`: exactly `google` and `bing`, each using the provider object below.

Each provider object requires `state` and may contain `performance`, `sitemap`, and `inspectionSample`. No other keys or free-text values are accepted. The top-level window describes the report's requested scope. A provider's supplied performance values must carry their own actual period; different periods are displayed separately and are never treated as directly comparable. The top-level `asOf` is shown as supplied and is not used to invent freshness.

| Field | Shape and meaning |
| --- | --- |
| `state` | `healthy`, `insufficient-data`, `expired-access`, or `fetch-failure`. Healthy requires at least one supplied data field. Insufficient data may have partial or no data. The two failure states carry no measurements, preventing stale values from being presented as current. |
| `performance` | Optional object requiring its own `window` with `start` and `end` UTC instants in the same strict format. It must also supply `clicks`, `impressions`, or both. A supplied integer `0` is a measured zero. An omitted key is unavailable and is rendered as such. Its actual window is printed under that provider, so unequal Google/Bing periods remain visibly separate. |
| `sitemap` | Optional object with `status` equal to `success`, `pending`, or `reported-errors`; optional `submittedUrlCount` and `reportedErrorCount` are supplied non-negative integers. `reported-errors` requires a positive reported error count, and positive errors require that status. These are only the normalized summary fields supplied by the caller. |
| `inspectionSample` | Optional object with non-negative integer `checked`, `indexed`, `notIndexed`, and `unknown` counts. `checked` must be positive and the three result counts must sum to it. Output explicitly labels this as a sample and never treats it as a site-wide index report. |

All counts must be finite safe integers from zero through `Number.MAX_SAFE_INTEGER`. UTC instants must be real calendar dates and canonical `Z` timestamps; offsets, local times, impossible dates, and reversed/empty windows are rejected. The full JSON input is limited to 64 KiB. Unknown keys, unsupported enum values, contradictory fields, malformed JSON, or invalid/missing required fields produce a nonzero exit and a short fixed diagnostic on standard error. Diagnostics never echo input.

## Clearly fictional synthetic example

The values below are invented only to demonstrate the format. Do not treat them as a measurement or baseline.

```json
{
  "schemaVersion": 1,
  "window": {
    "start": "2026-11-18T00:00:00Z",
    "end": "2026-12-16T00:00:00Z"
  },
  "asOf": "2026-12-18T00:00:00Z",
  "providers": {
    "google": {
      "state": "healthy",
      "performance": {
        "window": { "start": "2026-11-18T00:00:00Z", "end": "2026-12-16T00:00:00Z" },
        "clicks": 0,
        "impressions": 740
      },
      "sitemap": { "status": "success", "submittedUrlCount": 1, "reportedErrorCount": 0 },
      "inspectionSample": { "checked": 2, "indexed": 1, "notIndexed": 0, "unknown": 1 }
    },
    "bing": {
      "state": "insufficient-data",
      "performance": {
        "window": { "start": "2026-12-01T00:00:00Z", "end": "2026-12-16T00:00:00Z" },
        "clicks": 3
      },
      "sitemap": { "status": "pending" }
    }
  }
}
```

In the output, Google's `0` clicks remains a measured zero. Bing impressions are “unavailable (not supplied),” not zero. The different supplied performance windows are printed separately and not compared. The sample's `indexed` count is reported only as the supplied sample result; it does not describe site-wide indexing. No provider freshness or delivery success is inferred.

## Private data boundary

This repository documentation contains only fictional synthetic values. Any future real input and output must remain private, outside this repository, source history, build output, CI logs, and uploaded artifacts. Do not put credentials, recipient/sender addresses, raw provider responses, query/page rows, raw API errors, visitor data, or arbitrary text in this schema. Future collection, consent, credential storage, host, scheduling, retention, and delivery each require separate authorization and are outside this module.

## Google Search performance adapter

Import `normalizeGoogleSearchPerformance` from
[`scripts/normalize-google-search-performance.mjs`](../scripts/normalize-google-search-performance.mjs).
Pass the returned object as `providers.google` in the version 1 report.
This synthetic input describes one property-wide Search Analytics result.

```json
{
  "schemaVersion": 1,
  "asOf": "2026-03-09T07:00:00Z",
  "outcome": "response",
  "request": {
    "startDate": "2026-03-08",
    "endDate": "2026-03-08",
    "dimensions": [],
    "dimensionFilterGroups": [],
    "type": "web",
    "scope": "overall",
    "aggregationType": "byProperty",
    "dataState": "final",
    "startRow": 0
  },
  "response": {
    "responseAggregationType": "byProperty",
    "rows": [{ "clicks": 0, "impressions": 17 }]
  }
}
```

Both request dates are inclusive Pacific calendar dates. The window starts at
midnight in `America/Los_Angeles` on the first day and excludes midnight
immediately after the last included date and all later times. In this example the window runs from `2026-03-08T08:00:00Z` to
`2026-03-09T07:00:00Z` (23 hours). The autumn transition can produce a 25-hour
day. The exclusive end must be at or before the supplied UTC `asOf`.

Keep all request settings as shown except the dates. The adapter rejects
filters, dimensions, pagination, unexpected fields, other aggregation types
and multiple rows. It never sums top rows. A single row needs at least one
count. Explicit zero survives and omitted counts stay unavailable. Optional
`keys` must be empty. Optional `ctr` (0 through 1) and `position` (nonnegative)
must be finite and are discarded. Absent or empty `rows` yields
`insufficient-data`.

For `unavailable`, `expired-access` or `fetch-failure`, omit `response` entirely.
The first maps to `insufficient-data` and the other two preserve their state.
None carries measurements. Never pass raw errors, URLs, queries or credentials.

The caller declares `dataState: "final"`. The response cannot establish which
request produced it. This offline transformation supplies no verified baseline,
account checks, data collection, storage, scheduling or delivery.

# Production system state

Verified: 2026-07-17

This document is the canonical description of what is deployed. Architecture proposals and future operating standards in other documents must not be read as already implemented unless they also appear here or in executable configuration.

## Production endpoints

| Surface | Endpoint | Current role |
| --- | --- | --- |
| Website | `https://mantoshkumar1.github.io/` | Static engineering portfolio and publication |
| Ask Mantosh | `https://ask-mantosh.mantoshk234.workers.dev/` | Public evidence-backed question endpoint; accepts `POST /` and `POST /chat` |
| Health | `https://ask-mantosh.mantoshk234.workers.dev/health` | Unauthenticated service health without configuration details |
| Knowledge indexing | `POST /internal/index` | GitHub OIDC or manual recovery token only; intentionally unavailable to browsers through CORS |

Last verified Worker deployment: GitHub's latest recorded release as of 2026-12-15 UTC was the [2026-12-02 automatic release](https://github.com/mantoshkumar1/mantoshkumar1.github.io/pull/198#issuecomment-7358906286) of source `40a4782a020aa89dff3f7b027a26c7cda57ad5a6`. Its [original release receipt](https://github.com/mantoshkumar1/mantoshkumar1.github.io/issues/77#issuecomment-7358571673) records version `44d46b82-f817-4203-b58d-935aa408af53`, successful version correlation, production smoke and final production observation at release time. The released source and repository both declare the answer-policy cache namespace `visitor-intent-v51-outside-nokia-evidence`. This dated release record does not establish the current provider version or traffic allocation.

## Published inventory

- SEO-configured public pages: home, projects index, seven project case studies, Insights index, ten engineering articles and notes, experience, résumé, contact, a live Buttondown email subscription with RSS, accessibility statement, and custom 404.
- The repository contains 22 public Ask Mantosh documents: seven project sources, ten Insights sources, three résumé-backed experience and academic-achievement sources, one role-by-role résumé source, and one evidence-backed profile and fit guide. This source inventory does not establish the live indexed document count.
- Whole-site Ask Mantosh coverage: 19 evidence-bearing routes, seven deterministic utility destinations, and nine explicit no-index legacy or error routes cover all 34 public HTML routes.
- One résumé PDF served for in-browser preview and explicit download.
- Sitemap, RSS feed, `robots.txt`, `llms.txt`, JSON-LD, Open Graph, Twitter Card, manifest, icons, and a 1200×630 social image.
- A visitor-controlled Auto, Light, Dark, Soft, and High contrast appearance setting. Soft is the first-visit default; an early initializer prevents a dark-theme flash, explicit choices persist on the device, and Auto follows the operating system.
- English remains the authoritative content language. Pages expose standard language metadata and selectable text for browser translation; the site does not infer language from location or load a third-party translation widget.
- Single-destination Insight cards expose the whole card as one link, while project cards preserve separate case-study, product, and source destinations. Long-form Insight pages use a compact reading rhythm distinct from broader landing-page spacing.
- Page density is intentional: homepage sections render at their real height without synthetic off-screen placeholders; landing, case-study, article, and mobile shells use separate compact spacing scales so the next useful decision arrives sooner without reducing touch-target size. Every project case study opens with the engineering question it answers, then separates the problem, challenge, personal contribution, decisions, before-and-after outcome, available evidence, transferable capabilities, and honest reflection. A four-link closing path connects a related project, Insight, engineering principle, and Ask Mantosh. Empty evidence placeholders are prohibited; confidential projects state their public evidence boundary instead of implying unpublished proof.

## Proposed social preview implementation (draft branch only)

The candidate branch `feat/49-social-preview-cards-r891`, integrated with main `15d727520ff8f31f8e034f72770eb61a9da1f41c`, adds deterministic 1200×630 cards generated from public project and Insight metadata. It requires the already installed Playwright Chromium browser, does not download browsers or fetch external resources, and leaves utility-page fallback metadata in place. Generated images are checked against the existing per-image and aggregate budgets; JPEG quality steps down deterministically only as needed to leave a 12 KiB safety margin under the whole-site budget.

This is branch-scope documentation, not a production-state claim. It does not establish passing CI, the separate human protected-path review, a merge, or deployment.

## Visitor flows

```mermaid
flowchart LR
  V["Visitor"] --> H["GitHub Pages"]
  H --> E["Engineering evidence"]
  H --> R["Résumé preview or download"]
  H --> C["Prepared email, copy address, LinkedIn, GitHub"]
  H --> A["Ask Mantosh panel"]
  A --> W["Cloudflare Worker"]
  W --> S["Deterministic greetings, courtesies, and light banter"]
  W --> N["Deterministic navigation"]
  W --> Q["Validated knowledge question"]
  Q --> D["D1 FTS5"]
  Q --> X["Vectorize"]
  Q --> M["Workers AI embedding and generation"]
  D --> G["Grounded answer"]
  X --> G
  M --> G
  G --> A
```

The first-party AI-referral source path attempts the existing AI referral/source payload immediately if Plausible's callback exists, otherwise once after the configured loader's success notification, with a fresh callback type check. An absent callback or script failure does not establish a forwarding receipt. Source/component regression evidence does not establish deployed provider delivery or collection.

The chat UI streams the response, immediately renders links, lists, headings, and bold emphasis with a safe built-in Markdown fallback, then sanitizes enhanced Markdown, presents only canonical sources actually used, and turns backend recommendations into zero to two related-reading links. It accepts only concise one-line follow-up questions and replaces malformed or overlong suggestions with bounded contextual fallbacks, then shows one compact next-question action above the composer after every successful grounded answer and restored session. New conversations receive a randomized portfolio-wide prompt set, while documented project pages receive three page-specific prompts. The first message submits immediately with a balanced presentation; question intent controls depth and emphasis without classifying the visitor. The UI supports retry/copy actions, traps focus, minimizes without losing the session, restores response metadata with the conversation, exports the visible conversation as a local text file without internal identifiers, and provides an explicit close-and-clear action. Simple greetings, thanks, farewells, capability questions, and bounded light banter receive deterministic conversational replies without retrieval or AI use. Exact public-profile questions read allowlisted facts synchronized from the canonical `about-mantosh` knowledge document into D1; employer, role, location, work-authorization, experience, capability, and skill values are not duplicated in Worker routes. Natural profile wording—including questions about what kind of person or engineer Mantosh is—routes to the published professional profile and technical evidence without inferring private personality. Subjective praise or skepticism is answered as opinion followed by concise published evidence. Home, Projects, Insights, Experience, Resume, Contact, Newsletter, Accessibility, named-project, and latest-article requests navigate directly without retrieval or generation. Before embeddings, a confidence-based D1 lexical gate rejects only sufficiently specific zero-match questions; lexical matches and uncertain questions continue through hybrid retrieval. Allowlisted aggregate counters record gate outcomes, coverage bands, downstream knowledge gaps, and estimated avoided AI calls without visitor text. Clearly unrelated topics receive one short portfolio-scope redirect with no sources, related reading, evidence footer, or generated follow-up. In source, the three existing standard deterministic redirects and the clearly-unrelated lexical gate mark suppression explicitly; the client honors that boolean (or the older lexical decision), persists it across reloads, and clears it before a retry. Grounded and other unmarked replies retain their existing follow-up behavior. Old unmarked deterministic Worker replies and unmarked saved conversations cannot be retroactively classified. Worker and Pages releases are independently versioned; this source contract does not establish their live rollout. If the model omits its Sources section, the Worker inserts the canonical retrieved source rather than exposing an internal citation-formatting failure.

## Knowledge publication flow

1. A reviewed document with complete YAML front matter is committed under `knowledge/`.
2. A push to `main` triggers `.github/workflows/sync-knowledge.yml` for relevant paths.
3. GitHub issues a short-lived OIDC token with audience `ask-mantosh-indexer`.
4. The Worker verifies token signature, repository, workflow, branch, event, audience, and expiry.
5. The indexer validates, chunks, embeds, and upserts public documents into D1 and Vectorize. Allowlisted facts from approved canonical profile and experience documents also update D1 `profile_facts`; deletes and renames remove prior records.
6. Draft and private documents remain excluded from public retrieval.

## Runtime configuration

The committed production configuration uses:

- exact allowed origin `https://mantoshkumar1.github.io`;
- Workers AI model `@cf/meta/llama-3.1-8b-instruct-fast`;
- embedding model `@cf/baai/bge-m3` with the 1024-dimension `ask-mantosh-knowledge-v3` Vectorize index;
- D1 database `personal-website-knowledge`;
- five retrieved chunks and an 8,000-character context budget;
- 20-second AI timeout, 300 output-token cap, and 6,000-character answer cap;
- 30 requests per minute per network fingerprint through the Cloudflare rate-limiter binding for broad abuse protection, plus a separate shared D1 allowance of 30 requests per minute for retrieval/AI-bound requests;
- 450 AI-bearing requests per UTC day through D1;
- six retained conversation turns and a 24-hour session TTL.

Cloudflare Cache API stores eligible embeddings, retrieval candidates, and first-turn answers for 15, 5, and 10 minutes respectively. The optional `CACHE_VERSION` KV binding is not configured in the committed production file, so knowledge-index invalidation currently relies on TTL expiry and the fallback version. Answer-policy changes explicitly advance `ANSWER_POLICY_VERSION`—currently `visitor-intent-v51-outside-nokia-evidence` in the repository. For eligible non-streaming first-turn requests, the source fingerprints the answer-policy version, knowledge version, validated audience (default `general`), and normalized question as the response-cache key. This is an explicit known limitation, not an undocumented guarantee.

## Security and privacy controls

The repository's [Privacy and data use page](../privacy/) describes the published implementation's analytics, newsletter handoff, Ask Mantosh processing, and browser storage. Its retention description follows source code and configuration defaults; it is not an independent observation of deployed retention or third-party account settings. The page does not promise provider-wide deletion, anonymity, or AI-training restrictions, and the site form does not verify Buttondown confirmation, delivery, or unsubscribe completion.

- Exact-origin CORS; no browser bearer secret and no cookie authentication.
- Mandatory Cloudflare rate-limiter binding for every request plus strict D1 minute/day counters only for retrieval/AI-bound requests; the Worker fails closed when the mandatory limiter is unavailable.
- The widget shows **Try again** for ordinary errors, sending another request with the existing turn when eligible. For HTTP 429 with code `request_rate_limit_reached`, **Use this question** locally fills an empty composer or preserves a nonempty draft and focuses the input without sending a request or adding a turn. A later accepted send is a separate action. This source behavior does not establish quota reset timing or deployed provider state.
- JSON validation, 16 KiB body cap, normalized bounded questions, timeouts, output-size checks, and generic provider errors.
- Evidence-only prompting, public-visibility filtering, prompt-injection boundaries, approved citation URLs, and sanitized frontend Markdown.
- Low-information questions are clarified before retrieval, and semantic-only matches below 0.40 cannot trigger generation without lexical support.
- CSP, HSTS, `nosniff`, frame denial, restrictive permissions policy, and no-referrer on Worker responses.
- No raw question text, IP address, authorization header, or cookie storage in analytics; only aggregate hashed dimensions.

## Deployment and verification

GitHub Pages and technical audits run automatically on pushes to `main`. Worker deployment is a separate Wrangler operation; D1 migrations are additive and must be applied before code that depends on them. The production Worker exposes `/health`, and knowledge synchronization is independent of Worker deployment. The offline evaluator imports the same Worker entry point with controlled bindings, so it does not call the deployed service or consume production quota.

The committed Pages build copies the source privacy page into `dist/privacy/index.html`. The Pages-output regression builds the actual repository artifact, verifies the privacy body, canonical URL, homepage link and sitemap entry, and rejects an output copy with only the privacy directory removed while checking private/source exclusions. These are repository build checks, not an observation that this revision is deployed. Static-page delivery is separate from knowledge synchronization and deploying the Ask Mantosh Worker; its privacy navigation is not verified live by this build check.

The repository currently enforces:

- static build and SEO generation;
- indexable-page structure and metadata checks;
- crawler/discoverability checks;
- internal link, fragment, and asset validation;
- documentation drift checks;
- autonomous content-lane counts and explicit zero-content states;
- 94 total Worker tests: 90 Worker contract tests in [`chat-worker/test/worker.test.js`](../chat-worker/test/worker.test.js) cover deterministic social, light-banter, visitor-local and profile-location date/time utility, navigation, knowledge-backed public-profile fact, privacy-boundary, confidence-based lexical relevance gating, privacy-safe aggregate telemetry, transcript-derived scope routing, achievement, clickable distinct project-evidence, engineering-decision, career-wide versus project-scoped ownership, outcome routing, deterministic employer-attributed outside-Nokia evidence, conversation-aware follow-up de-duplication and breadth prompts, authoritative-source routing for distinct technical-skills and value-fit response modes, natural profile-language routing, security, quota isolation, OIDC, retrieval, concise and explicitly detailed response modes, collapsed-Markdown repair, prompt, citation normalization and repair, one-shot invalid-output recovery, unsupported-answer source suppression, repetition and control-tag sanitization, verification-failure messaging, and failure-path tests, plus the additive JSON/SSE unrelated-redirect marker regression. The suite also includes 4 profile-overview tests in [`chat-worker/test/profile-overview.test.js`](https://github.com/mantoshkumar1/mantoshkumar1.github.io/blob/33017cbae70ab527402c4127d26f14a6d112c619/chat-worker/test/profile-overview.test.js). The current repository floor is 94, recorded in [`.test-count`](../.test-count) and enforced by [`scripts/audit-test-floor.mjs`](https://github.com/mantoshkumar1/mantoshkumar1.github.io/blob/33017cbae70ab527402c4127d26f14a6d112c619/scripts/audit-test-floor.mjs). Dated hosted PR #126 merge checks (2026-10-27; head `a6139b27902acf3f39d605512ff49e859bedbcb4`, base `30066ff17b2873e3004a14816ca2352661e2f083`) recorded 93/93 Worker tests in the [floor job](https://github.com/mantoshkumar1/mantoshkumar1.github.io/actions/runs/40558194878/job/122379812354) and [audit job](https://github.com/mantoshkumar1/mantoshkumar1.github.io/actions/runs/40558194877/job/122379813314). This is repository CI evidence, not verification of tests against deployed Worker code;
- 554 labelled Ask Mantosh evaluation cases with 9,734 objective assertions covering 74 focused regressions plus recruiter, student, curious-visitor, spouse, colleague, and founder questions across social, navigation, unsupported, achievement, ownership, skills, fit, grounded-answer, and adversarial behavior;
- a whole-site coverage audit that fails when any public HTML route lacks reviewed evidence, deterministic navigation, or a documented no-index exclusion;
- static UI guards for immediate safe Markdown rendering.
- Playwright runs the full critical-page, navigation, appearance, accessibility and Ask Mantosh suite on desktop and mobile Chromium. The SEO audit also runs three focused cases on each of desktop Chromium, Firefox and Linux WebKit; the Pages build retains Chromium coverage. At source main `1b11137e67edf2d92742a8d6a256d5826fc199d1`, the [Technical SEO run](https://github.com/mantoshkumar1/mantoshkumar1.github.io/actions/runs/51122745691) on 2026-12-22 recorded 81 browser checks (72 suite and 9 focused). This is repository CI evidence, not a deployed-site or physical-device result. A hosted PR #126 audit run dated 2026-10-27 (head `a6139b27902acf3f39d605512ff49e859bedbcb4`, base `30066ff17b2873e3004a14816ca2352661e2f083`) recorded 62/62 checks in aggregate across the two configured projects ([raw audit job log](https://github.com/mantoshkumar1/mantoshkumar1.github.io/actions/runs/40558194877/job/122379813314); [runner configuration](https://github.com/mantoshkumar1/mantoshkumar1.github.io/blob/33017cbae70ab527402c4127d26f14a6d112c619/playwright.config.mjs)). This is a dated CI total, not a fixed per-project count or a live production result;
- generated artifact budgets of 36 KB per HTML page, 100 KB per CSS file, 60 KB total JavaScript, 180 KB per image, and 1 MB for the public artifact excluding the résumé PDF;
- a revision-aware post-deployment smoke check for the homepage, published evaluation evidence, RSS feed, Ask Mantosh health, and deterministic newsletter navigation.

## Known limits

- Ask Mantosh's evidence scope is limited to the public repository corpus listed above; outside deterministic greetings, courtesies, light banter, and navigation, Ask Mantosh keeps answers within published evidence and clearly redirects unsupported topics. The live indexed document count has not been verified by this repository inventory.
- Public evidence has no fabricated employer metrics or inferred organizational outcomes.
- The Worker uses the Cloudflare free allocation and may return a clear 429 when safety or provider limits are reached.
- There is no authenticated user account, durable personal profile, staging environment declared in this repository, formal accessibility conformance audit, human-rated response benchmark, live-production retrieval benchmark, or automated production Core Web Vitals trace.
- Controlled fixtures make evaluation deterministic but do not measure live Vectorize recall, human preference, or user satisfaction.
- Automated coverage includes focused desktop Chromium, Firefox and Linux WebKit cases; Apple Safari and real-device visual review remain manual checks.
- The website origin is GitHub Pages rather than a custom domain.

These limits are deliberate or visible. They should change only with evidence, operational need, and updated documentation.

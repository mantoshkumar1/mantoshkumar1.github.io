# Documentation map

Use documents in this order when statements overlap:

1. Executable code and committed configuration define behavior.
2. [`SYSTEM_STATE.md`](SYSTEM_STATE.md) records the verified production inventory, endpoints, controls, and known limits.
3. [`../chat-worker/docs/`](../chat-worker/docs/) explains subsystem architecture, policy, deployment, security, cost, maintenance, and troubleshooting.
4. [`PUBLISHING_INSIGHTS.md`](PUBLISHING_INSIGHTS.md) defines how a human-readable insight and Ask Mantosh knowledge source are published together.
5. [`PUBLISHING_PROJECTS.md`](PUBLISHING_PROJECTS.md) defines project publication and the homepage Selected Projects editorial selection.
6. [`LINKEDIN_CONTENT_AUDIT.md`](LINKEDIN_CONTENT_AUDIT.md) records reviewed LinkedIn posts and publication decisions.
7. [`ai-discoverability.md`](ai-discoverability.md) explains crawler, structured-data, sitemap, submission, and AI-referral practices.
8. [`../VISION.md`](../VISION.md) describes durable product intent rather than deployed state.
9. [`RELEASE_CONFIDENCE.md`](RELEASE_CONFIDENCE.md) explains browser journeys, accessibility checks, performance budgets, post-deploy smoke tests, and their limits. See [`BROWSER_ENVIRONMENT.md`](BROWSER_ENVIRONMENT.md) for shared local browser provisioning and verification.
10. [`REAL_DEVICE_REVIEW.md`](REAL_DEVICE_REVIEW.md) provides a focused manual checklist for release-sensitive physical-device and browser checks.
11. [`BACKLOG.md`](BACKLOG.md) records planned work that is not yet built. Nothing in it is published or claimed; an item leaves only when working evidence exists.
12. [`WEBSITE_OPERATIONS_ACCESS.md`](WEBSITE_OPERATIONS_ACCESS.md) maps source-declared website services and safe operator-access boundaries without asserting private account or credential state.

Documentation changes run through `scripts/audit-docs.mjs`, which checks deployed endpoint references, production configuration values, public knowledge and Worker-test counts, prohibited stale wording, workflow enforcement, and local Markdown links.

When behavior changes, update executable tests and `SYSTEM_STATE.md` in the same commit. When only a future standard changes, keep it out of `SYSTEM_STATE.md` until production evidence exists.

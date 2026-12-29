# Website operator access guide

This is a secret-free map of the services the repository says support the website and where an authorized operator can find the related operating documentation. It is not an access grant or a verified credential inventory. Do not add account identities, private recovery details, credentials, secret values, or private provider records here.

This document is repository documentation. The Pages build copies an explicit list of public entries and does not include `docs/`; see [`build-pages.mjs`](../scripts/build-pages.mjs).

## Start with the source of truth

- [Production system state](SYSTEM_STATE.md) describes the verified production inventory and its limits.
- [Repository README](../README.md) describes the site and its normal repository workflows.
- [Worker operations](../chat-worker/README.md) and the [Worker deployment guide](../chat-worker/docs/DEPLOYMENT.md) describe the separate Ask Mantosh Worker paths.
- [Search and AI discoverability](ai-discoverability.md) describes documented search-tool procedures.
- [Search report format](SEARCH_REPORT_FORMAT.md) defines an offline renderer for supplied, normalized input. It is not a live Google or Bing report, and email delivery is not implemented.
- [Release confidence](RELEASE_CONFIDENCE.md) explains the existing repository checks and their limits.

Executable code and committed configuration define behavior. A source declaration does not prove that a provider setting, account permission, secret, recovery path, or deployment is currently effective.

## Services and operator boundaries

| Service | Website purpose and source-declared path | What an operator still needs to confirm privately |
| --- | --- | --- |
| GitHub repository and GitHub Pages | Source control and static hosting. The repository README describes the Pages workflow; the [Pages workflow](../.github/workflows/deploy-pages.yml) declares the repository-side deployment path. See [GitHub Pages](https://docs.github.com/pages). | The owner's account identity, effective repository permissions, account recovery, and current settings are not established by these files. |
| Cloudflare Workers / Ask Mantosh | Separate Worker for the public evidence-backed question endpoint. The [Worker README](../chat-worker/README.md), [deployment guide](../chat-worker/docs/DEPLOYMENT.md), and [knowledge sync workflow](../.github/workflows/sync-knowledge.yml) describe Worker operations, GitHub OIDC for knowledge indexing, a separately documented manual recovery route, and the protected Worker release path. See [Cloudflare Workers](https://developers.cloudflare.com/workers/). | Actual Cloudflare account ownership, deployed configuration, effective permissions, credential or recovery-material existence/status, and storage are unknown here. Follow the documented release procedure; do not infer that access is available. |
| Buttondown | The newsletter page contains a Buttondown subscription form and RSS option; see [the source page](../newsletter/index.html) and [Buttondown](https://buttondown.com/). | Provider account identity, administration access, recovery, and provider-side state are not verified. The form's source is not evidence of a real subscription or delivery. |
| Plausible | The newsletter page contains the site's Plausible analytics script integration; see [the source page](../newsletter/index.html) and [Plausible](https://plausible.io/). | The source does not verify a live callback, collection, account identity, settings, or access/recovery. |
| Google Search Console and Bing Webmaster Tools | The repository documents sitemap and search-report procedures in [AI discoverability](ai-discoverability.md). See [Google Search Console](https://search.google.com/search-console) and [Bing Webmaster Tools](https://www.bing.com/webmasters/). The offline [report format](SEARCH_REPORT_FORMAT.md) does not collect provider data or send email. | No search-tool account identity, current access/recovery, provider credential, or live report is established by this guide. If search collection or delivery credentials are later provisioned, the owner's preference is to keep them in the existing portfolio note in 1Password rather than create separate items. This records a preference, not proof that an item or credential exists. |
| Custom domain or DNS | The current system-state document describes the website origin as GitHub Pages and does not identify a current custom-domain/DNS provider. | If a custom domain is introduced, ask the owner to identify the provider and authorized operator path before adding it to an inventory. No DNS service is assumed here. |

## Finding access and recovery information

Ask the owner through the established private process which approved access or recovery route applies and whether an appropriate 1Password item has been provisioned. Do not guess an account, item name, credential location, or recovery method from a repository name or configuration. Do not copy private details into this guide, issues, source history, reports, CI logs, or artifacts.

The public repository sources above document service roles and mechanisms only. They do not establish effective permissions, current provider state, active or obsolete credential status, successful recovery, actual 1Password contents, or whether every required item is stored. Those account- and vault-dependent parts of issue #40 remain for an authorized owner to verify.

No provider account, vault, browser session, secret, recovery material, or live form was accessed while preparing this guide.

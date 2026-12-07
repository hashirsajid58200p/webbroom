# Security Policy

## Local-First & Zero-Telemetry Architecture

WebBroom runs **100% locally** inside your browser with zero external servers, zero analytics, and zero data collection (`data_collection_permissions.required: ['none']` in `wxt.config.ts`):

- **On-Device Classifiers (`src/core/adClassifier.ts`, `src/core/slopScorer.ts`):** All ad-vs-content classification and optional AI-slop scoring execute locally using deterministic heuristics — no page content is ever transmitted to any external API.
- **Universal MV3 Protection (`wxt.config.ts`):** Uses `http://*/*` and `https://*/*` strictly to run local cosmetic filtering, click-hijack protection, and per-platform feed cleaning across 17 supported sites.
- **Declarative Net Request (`public/rules/`):** Network-level blocking of ads, trackers, popunders, and annoyances executes natively through 3 bundled MV3 `declarativeNetRequest` rulesets (`ads_trackers`, `popunder_redirects`, and `annoyances_streaming`) without intercepting or logging browsing payloads externally.
- **Main-World Redirect & Overlay Guard:** Blocks popunder `window.open` traps, suspicious navigation hijacks, and click-intercept overlays locally in-page, while keeping Private / Incognito tab state strictly in memory.

## Supported Versions

| Version | Supported |
| :--- | :--- |
| `1.0.x` | Yes |

## Reporting a Vulnerability

If you discover a security or privacy issue (for example, a main-world guard bypass, CSP/XSS issue in extension pages, or rule-parsing bug):

1. Please **do not** open a public issue with exploit details.
2. Report privately via GitHub Security Advisories on [`hashirsajid58200p/webbroom`](https://github.com/hashirsajid58200p/webbroom/security/advisories) or contact the maintainer directly.
3. Include reproduction steps, browser/version, and impact so a fix can be verified and released promptly.

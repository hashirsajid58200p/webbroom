# WebBroom v1.0.0 — Store Publishing & Launch Kit

> Store-compliant listings for **Firefox Add-ons (AMO)**, **Microsoft Edge Add-ons**, and **Chrome Web Store**.  
> Written around one clear single purpose (*blocking ads, popups, and web clutter locally*) with zero keyword stuffing and full policy transparency.

---

## 1. Core Metadata (All Stores)

### Extension Name (Matches `manifest.json`)
```text
WebBroom – Ad Blocker & Feed Cleaner
```

### Short Description / Summary (126 characters — fits Edge/CWS 132-char & AMO 250-char limits)
```text
Block ads, popups, redirects & trackers on every site and clean cluttered feeds across 17 platforms locally. Zero tracking.
```

### Public URLs
- **Homepage URL:** `https://github.com/hashirsajid58200p/webbroom`
- **Support URL:** `https://github.com/hashirsajid58200p/webbroom/issues`
- **Contribution / Support URL (AMO optional field):** `https://www.patreon.com/c/HashirSajid`
- **Privacy Policy URL:** `https://github.com/hashirsajid58200p/webbroom/blob/main/PRIVACY.md`
- **License:** `GNU General Public License v3.0 (GPL-3.0)`

---

## 2. Store Description (Paste into AMO, Edge Add-ons & Chrome Web Store)

```text
WebBroom is a fast, 100% local Manifest V3 content blocker that removes ads, trackers, surprise popup tabs, and distracting feed clutter so every website stays clean and quiet.

BLOCK ADS, TRACKERS & POPUP REDIRECTS — WITHOUT ADBLOCK WALLS
- Blocks display ads, tracking scripts, and popunder networks natively using bundled Manifest V3 rules
- Uses bait-safe filtering and silent local surrogates so websites load smoothly without "disable your adblocker" walls
- Stops clickunder hijacks, fake new-tab redirects, and invisible click traps placed over video players
- Skips YouTube video ads, hides sidebar ad cards, and unwraps tracking jump links automatically

CLEAN CLUTTERED FEEDS ACROSS 17 PLATFORMS
- YouTube: Hide Shorts shelves, open Shorts in the normal player, and hide already-watched videos
- Google, Bing & DuckDuckGo: Hide AI boxes, sponsored results, and spam domains (with uBlacklist import/export)
- Reddit, X, Instagram, Facebook, LinkedIn, TikTok, Threads, Twitch, Pinterest, Bluesky, Quora, Medium & Tumblr: Hide Reels, sponsored posts, suggested clutter, and login/app nags
- Optional AI Slop filter (off by default): Collapse low-effort AI posts and engagement-bait locally

SIMPLE CONTROLS
- Click the WebBroom toolbar icon on any site to toggle protection with one power button or pause for 15 minutes
- Works smoothly in Private / Incognito windows without saving private activity

100% FREE & PRIVATE
- Every feature is completely free and open source under the GNU GPL-3.0 License (with an optional Patreon tip link for anyone who wants to support development)
- Zero accounts, zero analytics, zero telemetry, and zero external servers
```

---

## 3. Store Categories & Search Tags

### Firefox Add-ons (AMO)
- **Categories (pick 2):** `Privacy & Security`, `Social & Communication`
- **Tags (clean, non-spammy):**
  `ad blocker`, `popup blocker`, `tracker blocker`, `privacy`, `feed cleaner`, `redirect blocker`, `youtube shorts`, `clean web`, `open source`, `lightweight`

### Microsoft Edge Add-ons
- **Category:** `Privacy & Security`
- **Search Terms (max 7):**
  1. `ad blocker`
  2. `popup blocker`
  3. `tracker blocker`
  4. `redirect blocker`
  5. `feed cleaner`
  6. `youtube ad blocker`
  7. `privacy`

---

## 4. Permission Justifications & Data Disclosures

### Single Purpose Statement
> Filters unwanted web clutter locally by blocking ads, trackers, popup redirects, and user-selected feed distractions across websites.

### Permission Justifications
| Permission | Justification for Store Reviewers |
| :--- | :--- |
| `declarativeNetRequest` | Blocks known ad, tracker, popunder, and annoyance network requests natively using static bundled JSON rulesets. |
| `storage` | Stores user preferences, per-site allowlists, custom blocklists, and local 7-day numeric counters on the user's device. |
| `activeTab` | Reads the active tab's title, hostname, and favicon when the user opens the popup so they can view live counts or toggle protection for the current site. |
| `http://*/*` & `https://*/*` | Required to hide cosmetic ads, stop popup click-hijacks, unwrap redirect links, and apply user-selected feed filters locally on websites the user visits. |

### Data Collection Certification
- **Collects user data?** **No** (`data_collection_permissions.required: ["none"]` in Firefox manifest)
- **Remote code execution?** **No** — 100% of scripts and rules are bundled inside the package.

---

## 5. Firefox AMO Source Code & Reviewer Build Notes

- **Gecko ID (Permanent):** `webbroom@hashirsajid58200p.github.io`
- **Extension file to upload:** `.output/webbroom-1.0.0-firefox.zip`
- **Source code archive to upload:** `.output/webbroom-1.0.0-sources.zip`
- **Paste into AMO "Notes to Reviewer":**

```text
WebBroom v1.0.0 is built with WXT (Vite/Rolldown) + TypeScript + React 19 with zero remote code, zero obfuscation, and zero telemetry.

Reproducible build instructions (tested on Ubuntu/Linux with Node.js v22.x and npm v10.x):
1. Extract webbroom-1.0.0-sources.zip
2. Run: npm ci
3. Run: npm run zip:firefox
4. Output matches .output/webbroom-1.0.0-firefox.zip (unpacked bundle in .output/firefox-mv3/).

MAIN-world content script note:
`content-scripts/universal-main.js` runs in `world: "MAIN"` strictly for core content-blocking functions using standard ES6 `Proxy` + `Reflect.apply` wrappers:
- Intercepting unsolicited clickunder `window.open` / hidden form-submit popups
- Pruning ad-placement fields from YouTube player JSON payloads and returning empty VAST/noop responses for ad-detector bait probes
- Inspecting Shadow DOM ad tiles while preserving real video players
No `Function.prototype.toString` tampering, no obfuscation, no remote code, and no external network requests are used.

Privacy & monetization note: All features are 100% free and run locally. Private/Incognito tab state stays strictly in memory. Footer links to Patreon/X/Discord/GitHub are strictly optional external links that open in a new tab.
```

---

## 6. Microsoft Edge Add-ons Reviewer Notes

- **Extension file to upload:** `.output/webbroom-1.0.0-chrome.zip`
- **Paste into Edge "Notes for certification":**

```text
WebBroom v1.0.0 is a 100% local-first MV3 ad blocker and feed cleaner.
- Zero telemetry, zero analytics, zero remote code. All features are 100% free (footer includes an optional voluntary Patreon tip link and social profile links that open in a new tab).
- Open the popup on any site to toggle protection with the centered power button or pause for 15 minutes.
- Click the Settings gear icon to configure Ads & Popups, all 17 platform cards, optional AI Slop filter (off by default), Blocklists, Slop Tester, and Backup.
```

---

## 7. Staged Rollout Checklist

1. **GitHub Live:** Clean `main` + `v1.0.0` tag pushed so `README.md` and `PRIVACY.md` are publicly reachable.
2. **Stage 1 — Firefox Add-ons (AMO):** Upload `webbroom-1.0.0-firefox.zip` + `webbroom-1.0.0-sources.zip` at `https://addons.mozilla.org/developers/`.
3. **Stage 2 — Microsoft Edge Add-ons:** Upload `webbroom-1.0.0-chrome.zip` at `https://partner.microsoft.com/dashboard/microsoftedge`.
4. **Stage 3 — Chrome Web Store (after a few days):** Submit the same verified `v1.0.0` package after Firefox & Edge are live and validated.

<p align="center">
  <img src="./public/icons/icon-128.png" width="88" height="88" alt="WebBroom logo" />
</p>

<h1 align="center">WebBroom</h1>

<p align="center">
  <strong>A fast, local-first Manifest V3 ad blocker and feed cleaner for Firefox, Edge, and Chrome.</strong><br />
  Blocks ads, trackers, popup redirects, and social feed clutter — without triggering adblock walls, with zero tracking and zero external servers.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-v1.0.0-16A34A?style=flat-square" alt="Version v1.0.0" />
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-3B82F6?style=flat-square" alt="GPL-3.0 License" /></a>
  <img src="https://img.shields.io/badge/Manifest-V3-111112?style=flat-square" alt="Manifest V3" />
  <img src="https://img.shields.io/badge/Privacy-100%25%20Local-16A34A?style=flat-square" alt="100% Local" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Firefox-Coming%20Soon-141e24?style=for-the-badge&logo=firefox-browser&logoColor=white" alt="Firefox Add-ons" />
  <img src="https://img.shields.io/badge/Edge-Coming%20Soon-141e24?style=for-the-badge&logo=microsoft-edge&logoColor=white" alt="Microsoft Edge Add-ons" />
  <img src="https://img.shields.io/badge/Chrome-Coming%20Soon-141e24?style=for-the-badge&logo=google-chrome&logoColor=white" alt="Chrome Web Store" />
</p>

<p align="center">
  <a href="https://www.patreon.com/c/HashirSajid"><img src="https://img.shields.io/badge/Patreon-Tip%20Me%20%2F%20Support%20My%20Work-FF424D?style=for-the-badge&logo=patreon&logoColor=white" alt="Support on Patreon" /></a>
  <a href="https://x.com/hs58200p"><img src="https://img.shields.io/badge/X-%40hs58200p-000000?style=for-the-badge&logo=x&logoColor=white" alt="Follow on X" /></a>
  <a href="https://discord.com/users/1348037205976940547"><img src="https://img.shields.io/badge/Discord-hashirsajid58200p-5865F2?style=for-the-badge&logo=discord&logoColor=white" alt="Connect on Discord" /></a>
  <a href="https://github.com/hashirsajid58200p"><img src="https://img.shields.io/badge/GitHub-More%20Projects-181717?style=for-the-badge&logo=github&logoColor=white" alt="More on GitHub" /></a>
</p>

> **WebBroom is 100% free and open source under GPL-3.0.** If it makes your browsing faster and quieter, leave a star or **[tip me on Patreon](https://www.patreon.com/c/HashirSajid)** to support ongoing development.

---

## Preview

| Quick Control Popup | 17-Platform Feed Controls |
| :---: | :---: |
| <img src="./docs/screenshots/popup-overview.png" width="320" alt="WebBroom popup with per-site power switch, quick toggles, 7-day counts, and support links" /> | <img src="./docs/screenshots/options-sites-rules.png" alt="WebBroom Settings showing 17 platform toggle cards" /> |
| *Per-site power toggle, 15-minute pause, and live block counts* | *Simple switches and per-site rules across 17 everyday platforms* |

| Ads &amp; Popups | Optional AI Slop Filter |
| :---: | :---: |
| <img src="./docs/screenshots/options-ad-redirect.png" alt="WebBroom Ads and Popups settings" /> | <img src="./docs/screenshots/options-ai-slop.png" alt="WebBroom optional AI Slop filter settings" /> |
| *Plain-English controls for ad blocking, popups, and allowlists* | *Opt-in local filter (off by default) with a built-in live tester* |

---

## What WebBroom Does

- **Blocks ads &amp; trackers without triggering adblock walls:** Uses 595 bundled MV3 `declarativeNetRequest` rules, bait-safe CSS, silent local surrogates, and native ES6 `Proxy` wrappers so pages keep working smoothly without *"disable your adblocker"* popups — plus a fast on-device classifier that protects real video players and image galleries.
- **Stops surprise popups &amp; click traps:** Blocks clickunder tabs, fake new-tab redirects, and invisible click overlays placed over video players, and unwraps tracking jump links automatically.
- **Cleans distracting feeds across 17 platforms:**
  - **YouTube:** Skips video ads, hides sidebar ad cards, hides Shorts shelves, opens Shorts in the regular player, and hides watched videos.
  - **Search (Google, Bing, DuckDuckGo):** Hides AI Overview / Copilot boxes, sponsored results, and spam domains (with uBlacklist rule import/export).
  - **Social &amp; Reading (Reddit, X, Instagram, Facebook, LinkedIn, TikTok, Threads, Twitch, Pinterest, Bluesky, Quora, Medium, Tumblr):** Hides Reels, sponsored posts, suggested clutter, and login/app nags.
- **Optional AI Slop filter (off by default):** Opt in anytime to collapse low-effort AI listicles, engagement-bait threads, and bot replies using 100% on-device scoring.
- **Private by design:** Zero accounts, zero analytics, zero remote filter downloads. Private/Incognito tab counts stay strictly in memory and are never saved to disk.

---

## Permissions Explained

WebBroom requests only the permissions required to filter ads and page clutter locally:

| Permission | Why It Is Needed |
| :--- | :--- |
| `declarativeNetRequest` | Blocks ad, tracker, and popunder requests at the browser network layer using bundled static JSON rules. |
| `storage` | Saves your settings, allowlists, custom rules, and numeric 7-day counters locally on your device. |
| `activeTab` | Displays the current website's name, icon, and live block count when you open the popup. |
| `http://*/*` &amp; `https://*/*` | Hides cosmetic ads, stops popup click-hijacks, and applies your chosen feed filters directly on pages you visit. |

Full policies: [Privacy Policy](./PRIVACY.md) · [Security Policy](./SECURITY.md)

---

## Build From Source

Requires **Node.js 20+** and **npm 10+**:

```bash
git clone https://github.com/hashirsajid58200p/webbroom.git
cd webbroom
npm ci
npm run build           # Edge / Chrome MV3 -> .output/chrome-mv3/
npm run build:firefox   # Firefox MV3       -> .output/firefox-mv3/
```

Run checks &amp; store packages:

```bash
npm run typecheck
npm test                # 73 Vitest unit tests
npm run test:e2e        # 9 Playwright end-to-end tests
npm run zip             # .output/webbroom-1.0.0-chrome.zip
npm run zip:firefox     # .output/webbroom-1.0.0-firefox.zip + sources.zip
```

---

## Support &amp; Follow

<p align="center">
  If WebBroom saves you time every day, consider supporting its development or following for updates and more open-source tools:
</p>

<p align="center">
  <a href="https://www.patreon.com/c/HashirSajid"><img src="https://img.shields.io/badge/Tip%20Me-Patreon-FF424D?style=for-the-badge&logo=patreon&logoColor=white" alt="Tip me on Patreon" /></a>
  <a href="https://x.com/hs58200p"><img src="https://img.shields.io/badge/Follow%20on%20X-%40hs58200p-000000?style=for-the-badge&logo=x&logoColor=white" alt="Follow on X" /></a>
  <a href="https://discord.com/users/1348037205976940547"><img src="https://img.shields.io/badge/Discord-hashirsajid58200p-5865F2?style=for-the-badge&logo=discord&logoColor=white" alt="Connect on Discord" /></a>
  <a href="https://github.com/hashirsajid58200p"><img src="https://img.shields.io/badge/GitHub-hashirsajid58200p-181717?style=for-the-badge&logo=github&logoColor=white" alt="Follow on GitHub" /></a>
</p>

---

## License

Released under the **[GNU General Public License v3.0](./LICENSE)** — Copyright (c) 2026 Hashir Sajid.  
This guarantees WebBroom stays free, open source, and protected against closed-source repackaging.

# Privacy Policy — WebBroom

**Effective Date:** December 7, 2026  
**Extension:** WebBroom – Ad Blocker & Feed Cleaner  
**Developer:** Hashir Sajid  
**Source Code:** https://github.com/hashirsajid58200p/webbroom

---

## Summary

**WebBroom collects zero user data.** Everything runs 100% locally inside your browser. There are no analytics, no telemetry, no remote filter downloads, no accounts, and no external servers.

---

## 1. Data We Do Not Collect

WebBroom does **not** collect, transmit, store remotely, sell, or share any of the following:

- Browsing history or visited URLs
- Search queries or webpage content
- Personal information, IP addresses, or device identifiers
- Usage analytics, crash reports, or telemetry events
- Cookies, authentication tokens, or form inputs

---

## 2. Local Storage Only

WebBroom stores only your own preferences and aggregate daily block counts locally on your device using your browser's `storage.local` API:

- Enabled/disabled toggles for ad blocking, redirect protection, platform rules, and optional AI slop filtering
- Your custom allowlisted sites, trusted redirect sites, and blocked domain/channel/keyword rules
- Aggregate 7-day numeric counters (e.g., number of ads or popups blocked — never which sites you visited)

You can export, inspect, reset, or delete this local data anytime from **WebBroom Settings → Backup**. Uninstalling the extension removes all local storage automatically.

---

## 3. Private / Incognito Browsing

When you grant WebBroom permission to run in Private / Incognito windows:

- Per-tab status and counts are kept strictly in temporary memory and cleared as soon as the private tab closes.
- Private tabs **never** write counts or state to persistent `storage.local`.

---

## 4. Permissions Explained

WebBroom requests only the permissions required to block ads, stop click-hijacks, and clean feeds locally:

| Permission | Purpose |
| :--- | :--- |
| `declarativeNetRequest` | Blocks ad, tracker, popunder, and redirect network requests natively using bundled local rulesets. |
| `storage` | Saves your local settings, allowlists, and numeric 7-day counters on your device. |
| `activeTab` | Displays the current site's name, icon, and live block count when you open the extension popup. |
| `http://*/*` & `https://*/*` | Applies cosmetic ad hiding, popunder/redirect protection, and platform feed cleaning directly on webpages you visit. |

---

## 5. Third-Party Services & Remote Code

- WebBroom contains **zero third-party SDKs, trackers, or external API calls**.
- All code and filter rules are packaged directly inside the extension bundle; no remote code is ever downloaded or executed.
- Optional support and social links inside the extension (Patreon, X, Discord, GitHub) simply open those websites in a new browser tab when clicked and never send data from WebBroom.

---

## 6. Contact

If you have questions about privacy or security, please open an issue at:  
https://github.com/hashirsajid58200p/webbroom/issues

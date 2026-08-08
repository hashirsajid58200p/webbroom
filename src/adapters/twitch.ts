import {
  applyRootGates,
  hideElementCleanly,
  restoreElement,
} from '@/core/domEngine';
import { createEmptyCounts, isFilteringPaused, sumCounts } from '@/core/storage';
import type { WebBroomSettings } from '@/core/types';
import type { AdapterScanResult, SiteAdapter } from './types';

export const TWITCH_PREPAINT_CSS = `
html[data-webbroom-tw-ads="1"] [data-a-target="video-ad-banner"],
html[data-webbroom-tw-ads="1"] .stream-display-ad__container,
html[data-webbroom-tw-ads="1"] .channel-leaderboard,
html[data-webbroom-tw-ads="1"] [data-test-selector="ad-banner-default-text"],
html[data-webbroom-tw-ads="1"] .prime-offers__pill {
  display: none !important;
}

html[data-webbroom-tw-sidebar="1"] [aria-label="Recommended Channels"],
html[data-webbroom-tw-sidebar="1"] [data-a-target="side-nav-recommended-section"] {
  display: none !important;
}
`;

function hasExactLeafText(root: Element, pattern: RegExp): boolean {
  const nodes = root.querySelectorAll('span, div, p, a');
  for (const node of nodes) {
    if (node.children.length > 0) continue;
    const text = (node.textContent ?? '').trim();
    if (pattern.test(text)) return true;
  }
  return false;
}

export function createTwitchAdapter(): SiteAdapter {
  const hiddenElements = new Set<HTMLElement>();

  const trackHide = (el: HTMLElement, reason: string, category: string) => {
    hideElementCleanly(el, reason, category);
    hiddenElements.add(el);
  };

  const reset = () => {
    for (const el of hiddenElements) {
      restoreElement(el);
    }
    hiddenElements.clear();
  };

  const syncGates = (doc: Document, settings: WebBroomSettings) => {
    const active = !isFilteringPaused(settings) && settings.sites.twitch.enabled;
    applyRootGates(doc, {
      'data-webbroom-tw-ads': active && settings.sites.twitch.hideAdBanners,
      'data-webbroom-tw-sidebar': active && settings.sites.twitch.hideSidebarClutter,
    });
  };

  const scan = (doc: Document, settings: WebBroomSettings): AdapterScanResult => {
    syncGates(doc, settings);
    const counts = createEmptyCounts();
    const tw = settings.sites.twitch;

    if (isFilteringPaused(settings) || !tw.enabled) {
      reset();
      return { counts, total: 0 };
    }

    // 1. Display / banner ad containers & Prime/Bits promos
    const banners = doc.querySelectorAll<HTMLElement>(
      '[data-a-target="video-ad-banner"], .stream-display-ad__container, [data-test-selector="ad-banner-default-text"], .prime-offers__pill, [data-testid="twitch-ad-banner"]',
    );
    for (const banner of banners) {
      if (tw.hideAdBanners) {
        trackHide(banner, 'Twitch ad banner', 'ads');
        counts.ads++;
      } else if (hiddenElements.has(banner)) {
        restoreElement(banner);
        hiddenElements.delete(banner);
      }
    }

    // 2. Sidebar recommended channels
    const sidebars = doc.querySelectorAll<HTMLElement>(
      '[aria-label="Recommended Channels"], [data-a-target="side-nav-recommended-section"]',
    );
    for (const sb of sidebars) {
      if (tw.hideSidebarClutter) {
        trackHide(sb, 'Twitch sidebar recommended', 'shorts');
        counts.shorts++;
      } else if (hiddenElements.has(sb)) {
        restoreElement(sb);
        hiddenElements.delete(sb);
      }
    }

    // 3. Promoted stream cards
    const cards = doc.querySelectorAll<HTMLElement>(
      '[data-target="directory-first-item"], article, [data-testid="twitch-stream-card"]',
    );
    for (const card of cards) {
      const isPromoted = hasExactLeafText(card, /^(?:promoted|sponsored|promoted by)$/i);
      if (tw.hidePromoted && isPromoted) {
        trackHide(card, 'Twitch Promoted stream', 'ads');
        counts.ads++;
      } else if (hiddenElements.has(card)) {
        restoreElement(card);
        hiddenElements.delete(card);
      }
    }

    return { counts, total: sumCounts(counts) };
  };

  return {
    site: 'twitch',
    prepaintCss: TWITCH_PREPAINT_CSS,
    styleId: 'webbroom-prepaint-twitch',
    spaEvents: [],
    syncGates,
    scan,
    reset,
  };
}

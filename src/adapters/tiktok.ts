import {
  applyRootGates,
  hideElementCleanly,
  restoreElement,
} from '@/core/domEngine';
import { createEmptyCounts, isFilteringPaused, sumCounts } from '@/core/storage';
import type { WebBroomSettings } from '@/core/types';
import type { AdapterScanResult, SiteAdapter } from './types';

export const TIKTOK_PREPAINT_CSS = `
html[data-webbroom-tt-nags="1"] [data-e2e="bottom-get-app-btn"],
html[data-webbroom-tt-nags="1"] [data-e2e="top-dm-promo"],
html[data-webbroom-tt-nags="1"] [class*="DivPromotionBanner"],
html[data-webbroom-tt-nags="1"] [class*="DivGetAppBanner"] {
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

export function createTikTokAdapter(): SiteAdapter {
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
    const active = !isFilteringPaused(settings) && settings.sites.tiktok.enabled;
    applyRootGates(doc, {
      'data-webbroom-tt-nags': active && settings.sites.tiktok.hidePromoNags,
    });
  };

  const scan = (doc: Document, settings: WebBroomSettings): AdapterScanResult => {
    syncGates(doc, settings);
    const counts = createEmptyCounts();
    const tt = settings.sites.tiktok;

    if (isFilteringPaused(settings) || !tt.enabled) {
      reset();
      return { counts, total: 0 };
    }

    // 1. Promo / Get App / Login nag banners
    const promoNags = doc.querySelectorAll<HTMLElement>(
      '[data-e2e="bottom-get-app-btn"], [class*="DivPromotionBanner"], [class*="DivGetAppBanner"], [data-testid="tiktok-promo-nag"]',
    );
    for (const nag of promoNags) {
      if (tt.hidePromoNags) {
        trackHide(nag, 'TikTok promo nag', 'ads');
        counts.ads++;
      } else if (hiddenElements.has(nag)) {
        restoreElement(nag);
        hiddenElements.delete(nag);
      }
    }

    // 2. Feed video items
    const items = doc.querySelectorAll<HTMLElement>(
      '[data-e2e="recommend-list-item-container"], article[data-e2e="feed-item"], [data-testid="tiktok-item"]',
    );
    for (const item of items) {
      const isSponsored =
        hasExactLeafText(item, /^(?:sponsored|ad|paid partnership)$/i) ||
        item.querySelector('[data-e2e="ad-badge"], [class*="SpanAdBadge"]') !== null;
      if (tt.hideSponsored && isSponsored) {
        trackHide(item, 'TikTok Sponsored', 'ads');
        counts.ads++;
        continue;
      }

      const isLive =
        hasExactLeafText(item, /^live$/i) ||
        item.querySelector('[data-e2e="live-card"], a[href*="/live"]') !== null;
      if (tt.hideLiveCards && isLive) {
        trackHide(item, 'TikTok LIVE card', 'shorts');
        counts.shorts++;
        continue;
      }

      if (hiddenElements.has(item)) {
        restoreElement(item);
        hiddenElements.delete(item);
      }
    }

    return { counts, total: sumCounts(counts) };
  };

  return {
    site: 'tiktok',
    prepaintCss: TIKTOK_PREPAINT_CSS,
    styleId: 'webbroom-prepaint-tiktok',
    spaEvents: [],
    syncGates,
    scan,
    reset,
  };
}

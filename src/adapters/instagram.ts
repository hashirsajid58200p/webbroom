import {
  applyRootGates,
  hideElementCleanly,
  restoreElement,
} from '@/core/domEngine';
import { createEmptyCounts, isFilteringPaused, sumCounts } from '@/core/storage';
import type { WebBroomSettings } from '@/core/types';
import { getInstagramReelsRedirectUrl } from '@/core/urlCleaner';
import type { AdapterCallbacks, AdapterScanResult, SiteAdapter } from './types';

export const INSTAGRAM_PREPAINT_CSS = `
html[data-webbroom-ig-reels="1"] nav a[href="/reels/"],
html[data-webbroom-ig-reels="1"] a[href="/reels/"],
html[data-webbroom-ig-reels="1"] [data-webbroom-ig-reels-shelf] {
  display: none !important;
}
`;

function hasExactLeafText(root: Element, pattern: RegExp): boolean {
  const nodes = root.querySelectorAll('span, div, a');
  for (const node of nodes) {
    if (node.children.length > 0) continue;
    const text = (node.textContent ?? '').trim();
    if (pattern.test(text)) return true;
  }
  return false;
}

export function createInstagramAdapter(callbacks: AdapterCallbacks = {}): SiteAdapter {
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
    const active = !isFilteringPaused(settings) && settings.sites.instagram.enabled;
    applyRootGates(doc, {
      'data-webbroom-ig-reels': active && settings.sites.instagram.hideReels,
    });
  };

  const handleNavigation = (doc: Document, settings: WebBroomSettings) => {
    syncGates(doc, settings);
    const active = !isFilteringPaused(settings) && settings.sites.instagram.enabled;
    if (!active || !settings.sites.instagram.redirectReels) return;
    const href = doc.defaultView?.location?.href;
    if (!href) return;
    const target = getInstagramReelsRedirectUrl(href);
    if (target && target !== href) {
      callbacks.onRedirect?.(target);
    }
  };

  const scan = (doc: Document, settings: WebBroomSettings): AdapterScanResult => {
    syncGates(doc, settings);
    const counts = createEmptyCounts();
    const ig = settings.sites.instagram;

    if (isFilteringPaused(settings) || !ig.enabled) {
      reset();
      return { counts, total: 0 };
    }

    if (ig.redirectReels) {
      const href = doc.defaultView?.location?.href;
      if (href) {
        const target = getInstagramReelsRedirectUrl(href);
        if (target && target !== href) {
          callbacks.onRedirect?.(target);
        }
      }
    }

    // 1. Reels navigation links & Reels shelves
    const reelNavLinks = doc.querySelectorAll<HTMLElement>(
      'nav a[href="/reels/"], a[href="/reels/"], [data-webbroom-ig-reels-shelf]',
    );
    for (const node of reelNavLinks) {
      const container = node.closest<HTMLElement>('li, [data-webbroom-ig-reels-shelf]') ?? node;
      if (ig.hideReels) {
        trackHide(container, 'Instagram Reels', 'shorts');
        counts.shorts++;
      } else if (hiddenElements.has(container)) {
        restoreElement(container);
        hiddenElements.delete(container);
      }
    }

    // 2. Feed articles (Reels in feed, Sponsored posts, Suggested posts)
    const articles = doc.querySelectorAll<HTMLElement>('article');
    for (const article of articles) {
      const isSponsored = hasExactLeafText(article, /^sponsored$/i);
      if (ig.hideSponsored && isSponsored) {
        trackHide(article, 'Instagram Sponsored', 'ads');
        counts.ads++;
        continue;
      }

      const isReelPost =
        article.querySelector('a[href*="/reel/"], a[href*="/reels/"]') !== null ||
        hasExactLeafText(article, /^reels?$/i);
      if (ig.hideReels && isReelPost) {
        trackHide(article, 'Instagram Reel', 'shorts');
        counts.shorts++;
        continue;
      }

      const isSuggested = hasExactLeafText(article, /^suggested for you$/i);
      if (ig.hideSuggested && isSuggested) {
        trackHide(article, 'Instagram Suggested', 'aiSlop');
        counts.aiSlop++;
        continue;
      }

      if (hiddenElements.has(article)) {
        restoreElement(article);
        hiddenElements.delete(article);
      }
    }

    return { counts, total: sumCounts(counts) };
  };

  return {
    site: 'instagram',
    prepaintCss: INSTAGRAM_PREPAINT_CSS,
    styleId: 'webbroom-prepaint-instagram',
    spaEvents: [],
    syncGates,
    scan,
    reset,
    handleNavigation,
  };
}

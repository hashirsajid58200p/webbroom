import {
  applyRootGates,
  hideElementCleanly,
  restoreElement,
} from '@/core/domEngine';
import { createEmptyCounts, isFilteringPaused, sumCounts } from '@/core/storage';
import type { WebBroomSettings } from '@/core/types';
import type { AdapterScanResult, SiteAdapter } from './types';

export const FACEBOOK_PREPAINT_CSS = `
html[data-webbroom-fb-reels="1"] [aria-label="Reels"],
html[data-webbroom-fb-reels="1"] [data-webbroom-fb-reels-shelf] {
  display: none !important;
}

html[data-webbroom-fb-stories="1"] [aria-label="Stories"],
html[data-webbroom-fb-stories="1"] [data-pagelet="Stories"] {
  display: none !important;
}
`;

function hasExactLeafText(root: Element, pattern: RegExp): boolean {
  const nodes = root.querySelectorAll('span, div, a, h2, h3, h4');
  for (const node of nodes) {
    if (node.children.length > 0) continue;
    const text = (node.textContent ?? '').trim();
    if (pattern.test(text)) return true;
  }
  return false;
}

export function createFacebookAdapter(): SiteAdapter {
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
    const active = !isFilteringPaused(settings) && settings.sites.facebook.enabled;
    applyRootGates(doc, {
      'data-webbroom-fb-reels': active && settings.sites.facebook.hideReels,
      'data-webbroom-fb-stories': active && settings.sites.facebook.hideStories,
    });
  };

  const scan = (doc: Document, settings: WebBroomSettings): AdapterScanResult => {
    syncGates(doc, settings);
    const counts = createEmptyCounts();
    const fb = settings.sites.facebook;

    if (isFilteringPaused(settings) || !fb.enabled) {
      reset();
      return { counts, total: 0 };
    }

    // 1. Stories tray
    const storiesNodes = doc.querySelectorAll<HTMLElement>(
      '[aria-label="Stories"], [data-pagelet="Stories"]',
    );
    for (const stories of storiesNodes) {
      if (fb.hideStories) {
        trackHide(stories, 'Facebook Stories', 'shorts');
        counts.shorts++;
      } else if (hiddenElements.has(stories)) {
        restoreElement(stories);
        hiddenElements.delete(stories);
      }
    }

    // 2. Reels shelves & Reels nav links
    const reelsShelves = doc.querySelectorAll<HTMLElement>(
      '[data-webbroom-fb-reels-shelf], [aria-label="Reels"], section, [data-pagelet^="FeedUnit"]',
    );
    const handledUnits = new Set<HTMLElement>();

    for (const unit of reelsShelves) {
      if (handledUnits.has(unit)) continue;
      const isReelsShelf =
        unit.hasAttribute('data-webbroom-fb-reels-shelf') ||
        unit.getAttribute('aria-label') === 'Reels' ||
        hasExactLeafText(unit, /^reels(?: and short videos)?$/i) ||
        unit.querySelector('a[href*="/reel/"]') !== null;

      if (isReelsShelf) {
        if (fb.hideReels) {
          trackHide(unit, 'Facebook Reels', 'shorts');
          handledUnits.add(unit);
          counts.shorts++;
          continue;
        } else if (hiddenElements.has(unit)) {
          restoreElement(unit);
          hiddenElements.delete(unit);
        }
      }

      const isPymk = hasExactLeafText(unit, /^people you may know$/i);
      if (isPymk) {
        if (fb.hidePeopleYouMayKnow) {
          trackHide(unit, 'People You May Know', 'ads');
          handledUnits.add(unit);
          counts.ads++;
          continue;
        } else if (hiddenElements.has(unit)) {
          restoreElement(unit);
          hiddenElements.delete(unit);
        }
      }
    }

    // 3. Feed posts (`[role="article"]`)
    const articles = doc.querySelectorAll<HTMLElement>('[role="article"]');
    for (const article of articles) {
      const outer = article.closest<HTMLElement>('[data-pagelet^="FeedUnit"]') ?? article;
      if (handledUnits.has(outer)) continue;

      const isSponsored =
        hasExactLeafText(article, /^sponsored$/i) ||
        article.querySelector('a[aria-label="Sponsored"]') !== null;
      if (fb.hideSponsored && isSponsored) {
        trackHide(outer, 'Facebook Sponsored', 'ads');
        handledUnits.add(outer);
        counts.ads++;
        continue;
      }

      const isReelCard = article.querySelector('a[href*="/reel/"]') !== null;
      if (fb.hideReels && isReelCard) {
        trackHide(outer, 'Facebook Reel', 'shorts');
        handledUnits.add(outer);
        counts.shorts++;
        continue;
      }

      if (hiddenElements.has(outer)) {
        restoreElement(outer);
        hiddenElements.delete(outer);
      }
    }

    return { counts, total: sumCounts(counts) };
  };

  return {
    site: 'facebook',
    prepaintCss: FACEBOOK_PREPAINT_CSS,
    styleId: 'webbroom-prepaint-facebook',
    spaEvents: [],
    syncGates,
    scan,
    reset,
  };
}

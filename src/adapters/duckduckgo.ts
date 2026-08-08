import { applyRootGates, hideElementCleanly, restoreElement } from '@/core/domEngine';
import { createEmptyCounts, isFilteringPaused, sumCounts } from '@/core/storage';
import type { WebBroomSettings } from '@/core/types';
import type { AdapterScanResult, SiteAdapter } from './types';

export const DUCKDUCKGO_PREPAINT_CSS = `
html[data-webbroom-ddg-ai="1"] [data-testid="duckassist"],
html[data-webbroom-ddg-ai="1"] .module--duckassist,
html[data-webbroom-ddg-ai="1"] [data-layout="ai_chat"] {
  display: none !important;
}
html[data-webbroom-ddg-ads="1"] .results--ads,
html[data-webbroom-ddg-ads="1"] [data-layout="ad"],
html[data-webbroom-ddg-ads="1"] li[data-layout="ad"] {
  display: none !important;
}
`;

export function createDuckDuckGoAdapter(): SiteAdapter {
  const hiddenElements = new Set<HTMLElement>();

  const trackHide = (el: HTMLElement, reason: string, category: string) => {
    hideElementCleanly(el, reason, category);
    hiddenElements.add(el);
  };

  const reset = () => {
    for (const el of hiddenElements) restoreElement(el);
    hiddenElements.clear();
  };

  const syncGates = (doc: Document, settings: WebBroomSettings) => {
    const active = !isFilteringPaused(settings) && settings.sites.duckduckgo.enabled;
    applyRootGates(doc, {
      'data-webbroom-ddg-ai': active && settings.sites.duckduckgo.hideAiAssist,
      'data-webbroom-ddg-ads': active && settings.sites.duckduckgo.hideSponsored,
    });
  };

  const scan = (doc: Document, settings: WebBroomSettings): AdapterScanResult => {
    syncGates(doc, settings);
    for (const el of hiddenElements) if (!el.isConnected) hiddenElements.delete(el);

    const counts = createEmptyCounts();
    const ddg = settings.sites.duckduckgo;

    if (isFilteringPaused(settings) || !ddg.enabled) {
      reset();
      return { counts, total: 0 };
    }

    const handled = new Set<HTMLElement>();

    if (ddg.hideAiAssist) {
      const aiNodes = doc.querySelectorAll<HTMLElement>(
        '[data-testid="duckassist"], .module--duckassist, [data-layout="ai_chat"]',
      );
      for (const el of aiNodes) {
        trackHide(el, 'DuckDuckGo AI Assist', 'aiOverview');
        handled.add(el);
        counts.aiOverview++;
      }
    }

    if (ddg.hideSponsored) {
      const adNodes = doc.querySelectorAll<HTMLElement>(
        '.results--ads, [data-layout="ad"], li[data-layout="ad"], [data-testid="ad"]',
      );
      for (const el of adNodes) {
        if (handled.has(el)) continue;
        trackHide(el, 'DuckDuckGo Sponsored', 'ads');
        handled.add(el);
        counts.ads++;
      }
    }

    for (const prev of Array.from(hiddenElements)) {
      if (!handled.has(prev)) {
        restoreElement(prev);
        hiddenElements.delete(prev);
      }
    }

    return { counts, total: sumCounts(counts) };
  };

  return {
    site: 'duckduckgo',
    prepaintCss: DUCKDUCKGO_PREPAINT_CSS,
    styleId: 'webbroom-prepaint-duckduckgo',
    spaEvents: [],
    syncGates,
    scan,
    reset,
  };
}

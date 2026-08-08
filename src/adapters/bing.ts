import { applyRootGates, hideElementCleanly, restoreElement } from '@/core/domEngine';
import { createEmptyCounts, isFilteringPaused, sumCounts } from '@/core/storage';
import type { WebBroomSettings } from '@/core/types';
import type { AdapterScanResult, SiteAdapter } from './types';

export const BING_PREPAINT_CSS = `
html[data-webbroom-bing-ai="1"] .b_ans:has([class*="gs_"], [id*="codex"], [class*="copilot"], cib-serp),
html[data-webbroom-bing-ai="1"] #b_sydConvCont,
html[data-webbroom-bing-ai="1"] .b_cs_ans {
  display: none !important;
}
html[data-webbroom-bing-ads="1"] li.b_ad,
html[data-webbroom-bing-ads="1"] .b_ad,
html[data-webbroom-bing-ads="1"] .b_adTop,
html[data-webbroom-bing-ads="1"] .b_adBottom {
  display: none !important;
}
`;

export function createBingAdapter(): SiteAdapter {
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
    const active = !isFilteringPaused(settings) && settings.sites.bing.enabled;
    applyRootGates(doc, {
      'data-webbroom-bing-ai': active && settings.sites.bing.hideCopilotAi,
      'data-webbroom-bing-ads': active && settings.sites.bing.hideSponsored,
    });
  };

  const scan = (doc: Document, settings: WebBroomSettings): AdapterScanResult => {
    syncGates(doc, settings);
    for (const el of hiddenElements) if (!el.isConnected) hiddenElements.delete(el);

    const counts = createEmptyCounts();
    const bing = settings.sites.bing;

    if (isFilteringPaused(settings) || !bing.enabled) {
      reset();
      return { counts, total: 0 };
    }

    const handled = new Set<HTMLElement>();

    if (bing.hideCopilotAi) {
      const aiNodes = doc.querySelectorAll<HTMLElement>(
        '#b_sydConvCont, .b_cs_ans, [data-testid="bing-copilot-answer"], .b_ans[data-bm*="copilot"]',
      );
      for (const el of aiNodes) {
        trackHide(el, 'Bing Copilot AI', 'aiOverview');
        handled.add(el);
        counts.aiOverview++;
      }
    }

    if (bing.hideSponsored) {
      const adNodes = doc.querySelectorAll<HTMLElement>(
        'li.b_ad, .b_ad, .b_adTop, .b_adBottom, .sb_adTA',
      );
      for (const el of adNodes) {
        if (handled.has(el)) continue;
        trackHide(el, 'Bing Sponsored ad', 'ads');
        handled.add(el);
        counts.ads++;
      }
    }

    if (bing.hideClutterModules) {
      const clutterNodes = doc.querySelectorAll<HTMLElement>(
        '.b_ans.b_mop, #b_pole .b_shopping, [data-testid="bing-short-videos"]',
      );
      for (const el of clutterNodes) {
        if (handled.has(el)) continue;
        trackHide(el, 'Bing clutter module', 'shorts');
        handled.add(el);
        counts.shorts++;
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
    site: 'bing',
    prepaintCss: BING_PREPAINT_CSS,
    styleId: 'webbroom-prepaint-bing',
    spaEvents: [],
    syncGates,
    scan,
    reset,
  };
}

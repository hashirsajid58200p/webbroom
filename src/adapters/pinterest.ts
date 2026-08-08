import {
  applyRootGates,
  fastTextHash,
  hideElementCleanly,
  restoreElement,
} from '@/core/domEngine';
import { scoreText } from '@/core/slopScorer';
import { createEmptyCounts, isFilteringPaused, sumCounts } from '@/core/storage';
import type { WebBroomSettings } from '@/core/types';
import { applySlopAction, clearSlopUiForTarget } from '@/ui/collapseStub';
import type { AdapterCallbacks, AdapterScanResult, SiteAdapter } from './types';

export const PINTEREST_PREPAINT_CSS = `
html[data-webbroom-pin-ads="1"] [data-test-id="pin-promoted"],
html[data-webbroom-pin-ads="1"] [data-test-id="promoted-pin-badge"] {
  display: none !important;
}
`;

function hasExactLeafText(root: Element, pattern: RegExp): boolean {
  const nodes = root.querySelectorAll('span, div, a, p');
  for (const node of nodes) {
    if (node.children.length > 0) continue;
    const text = (node.textContent ?? '').trim();
    if (pattern.test(text)) return true;
  }
  return false;
}

export function createPinterestAdapter(callbacks: AdapterCallbacks = {}): SiteAdapter {
  const revealedSignatures = new Set<string>();
  const hiddenElements = new Set<HTMLElement>();
  const slopTargets = new Set<HTMLElement>();

  const trackHide = (el: HTMLElement, reason: string, category: string) => {
    hideElementCleanly(el, reason, category);
    hiddenElements.add(el);
  };

  const reset = () => {
    for (const el of hiddenElements) {
      restoreElement(el);
    }
    hiddenElements.clear();

    for (const el of slopTargets) {
      clearSlopUiForTarget(el);
    }
    slopTargets.clear();
  };

  const syncGates = (doc: Document, settings: WebBroomSettings) => {
    const active = !isFilteringPaused(settings) && settings.sites.pinterest.enabled;
    applyRootGates(doc, {
      'data-webbroom-pin-ads': active && settings.sites.pinterest.hidePromoted,
    });
  };

  const scan = (doc: Document, settings: WebBroomSettings): AdapterScanResult => {
    syncGates(doc, settings);
    const counts = createEmptyCounts();
    const pin = settings.sites.pinterest;

    if (isFilteringPaused(settings) || !pin.enabled) {
      reset();
      return { counts, total: 0 };
    }

    const pins = doc.querySelectorAll<HTMLElement>(
      '[data-test-id="pin"], [data-test-id="pin-promoted"], [data-grid-item="true"], [data-testid="pinterest-pin"]',
    );

    for (const item of pins) {
      const isPromoted =
        item.getAttribute('data-test-id') === 'pin-promoted' ||
        item.querySelector('[data-test-id="promoted-pin-badge"]') !== null ||
        hasExactLeafText(item, /^(?:promoted|promoted by|sponsored)$/i);

      if (pin.hidePromoted && isPromoted) {
        clearSlopUiForTarget(item);
        trackHide(item, 'Promoted Pin', 'ads');
        counts.ads++;
        continue;
      }

      const isShopping =
        hasExactLeafText(item, /^(?:shop similar|shop the look|buy now)$/i) ||
        item.querySelector('[data-test-id="shop-similar"]') !== null;

      if (pin.hideShoppingClutter && isShopping) {
        clearSlopUiForTarget(item);
        trackHide(item, 'Pinterest Shopping clutter', 'shorts');
        counts.shorts++;
        continue;
      }

      if (hiddenElements.has(item)) {
        restoreElement(item);
        hiddenElements.delete(item);
      }

      // Optional AI Slop pin check
      const text = (item.textContent ?? '').trim();
      const signature = `pin-${fastTextHash(text.slice(0, 260))}`;
      if (
        !settings.aiSlop.enabled ||
        !pin.filterAiSlopPins ||
        revealedSignatures.has(signature)
      ) {
        if (slopTargets.has(item)) {
          clearSlopUiForTarget(item);
          slopTargets.delete(item);
        }
        continue;
      }

      const result = scoreText(text, {
        sensitivity: settings.aiSlop.sensitivity,
        context: 'post',
      });
      if (result.verdict === 'slop') {
        applySlopAction(item, {
          mode: settings.aiSlop.mode,
          signature,
          reason: result.reasons[0] ?? 'AI slop pin',
          score: result.score,
          category: 'aiSlop',
          onShowAnyway: () => {
            revealedSignatures.add(signature);
            callbacks.onRequestRescan?.();
          },
        });
        slopTargets.add(item);
        counts.aiSlop++;
      } else if (slopTargets.has(item)) {
        clearSlopUiForTarget(item);
        slopTargets.delete(item);
      }
    }

    return { counts, total: sumCounts(counts) };
  };

  return {
    site: 'pinterest',
    prepaintCss: PINTEREST_PREPAINT_CSS,
    styleId: 'webbroom-prepaint-pinterest',
    spaEvents: [],
    syncGates,
    scan,
    reset,
  };
}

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

export const QUORA_PREPAINT_CSS = `
html[data-webbroom-quora-ads="1"] .q-box[class*="ad_"],
html[data-webbroom-quora-ads="1"] [data-testid="sponsored_story"] {
  display: none !important;
}
html[data-webbroom-quora-nags="1"] .signup_wall_prevent_scroll,
html[data-webbroom-quora-nags="1"] [class*="SignupWall"],
html[data-webbroom-quora-nags="1"] [class*="AppBanner"] {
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

export function createQuoraAdapter(callbacks: AdapterCallbacks = {}): SiteAdapter {
  const revealedSignatures = new Set<string>();
  const hiddenElements = new Set<HTMLElement>();
  const slopTargets = new Set<HTMLElement>();

  const trackHide = (el: HTMLElement, reason: string, category: string) => {
    hideElementCleanly(el, reason, category);
    hiddenElements.add(el);
  };

  const reset = () => {
    for (const el of hiddenElements) restoreElement(el);
    hiddenElements.clear();
    for (const el of slopTargets) clearSlopUiForTarget(el);
    slopTargets.clear();
  };

  const syncGates = (doc: Document, settings: WebBroomSettings) => {
    const active = !isFilteringPaused(settings) && settings.sites.quora.enabled;
    applyRootGates(doc, {
      'data-webbroom-quora-ads': active && settings.sites.quora.hideSponsored,
      'data-webbroom-quora-nags': active && settings.sites.quora.hideLoginNags,
    });
  };

  const scan = (doc: Document, settings: WebBroomSettings): AdapterScanResult => {
    syncGates(doc, settings);
    for (const el of hiddenElements) if (!el.isConnected) hiddenElements.delete(el);
    for (const el of slopTargets) if (!el.isConnected) slopTargets.delete(el);

    const counts = createEmptyCounts();
    const quora = settings.sites.quora;

    if (isFilteringPaused(settings) || !quora.enabled) {
      reset();
      return { counts, total: 0 };
    }

    const allowAuthors = new Set(settings.allowlist.authors.map((a) => a.trim().toLowerCase()));

    // 1. Login / App nags
    if (quora.hideLoginNags) {
      const nags = doc.querySelectorAll<HTMLElement>(
        '[class*="SignupWall"], [class*="signup_wall"], [class*="AppBanner"]',
      );
      for (const nag of nags) {
        trackHide(nag, 'Quora signup nag', 'ads');
        counts.ads++;
      }
      if (doc.body?.classList.contains('signup_wall_prevent_scroll')) {
        doc.body.classList.remove('signup_wall_prevent_scroll');
      }
    }

    // 2. Feed / Answer cards
    const cards = doc.querySelectorAll<HTMLElement>(
      '[data-testid="sponsored_story"], .q-box.dom_annotate_multifeed_bundle_Answers, .q-box.dom_annotate_question_answer_item_0, article, [data-testid="quora-answer"]',
    );
    for (const card of cards) {
      const isSponsored =
        card.getAttribute('data-testid') === 'sponsored_story' ||
        hasExactLeafText(card, /^(?:sponsored|promoted|advertisement)$/i);
      if (quora.hideSponsored && isSponsored) {
        clearSlopUiForTarget(card);
        trackHide(card, 'Quora Sponsored', 'ads');
        counts.ads++;
        continue;
      }

      const isRelated = hasExactLeafText(card, /^(?:related|related answer|sponsored by)$/i);
      if (quora.hideRelatedClutter && isRelated) {
        clearSlopUiForTarget(card);
        trackHide(card, 'Quora Related clutter', 'shorts');
        counts.shorts++;
        continue;
      }

      if (hiddenElements.has(card)) {
        restoreElement(card);
        hiddenElements.delete(card);
      }

      const authorLink = card.querySelector<HTMLAnchorElement>('a[href*="/profile/"]');
      const author = (authorLink?.textContent ?? '').trim();
      const normAuthor = author.toLowerCase();
      const text = (card.textContent ?? '').trim();
      const signature = `quora-${fastTextHash(`${normAuthor}|${text.slice(0, 300)}`)}`;
      const isAllowlisted = normAuthor.length > 0 && allowAuthors.has(normAuthor);

      if (
        !settings.aiSlop.enabled ||
        !quora.filterAiSlopAnswers ||
        isAllowlisted ||
        revealedSignatures.has(signature)
      ) {
        if (slopTargets.has(card)) {
          clearSlopUiForTarget(card);
          slopTargets.delete(card);
        }
        continue;
      }

      const result = scoreText(text, {
        sensitivity: settings.aiSlop.sensitivity,
        context: 'post',
      });

      if (result.verdict === 'slop') {
        applySlopAction(card, {
          mode: settings.aiSlop.mode,
          signature,
          reason: result.reasons[0] ?? 'AI slop answer',
          score: result.score,
          category: 'aiSlop',
          allowLabel: author ? `Allow ${author}` : undefined,
          onShowAnyway: () => {
            revealedSignatures.add(signature);
            callbacks.onRequestRescan?.();
          },
          onAllow: normAuthor
            ? () => {
                callbacks.onAllowAuthor?.(normAuthor);
                callbacks.onRequestRescan?.();
              }
            : undefined,
        });
        slopTargets.add(card);
        counts.aiSlop++;
      } else if (slopTargets.has(card)) {
        clearSlopUiForTarget(card);
        slopTargets.delete(card);
      }
    }

    return { counts, total: sumCounts(counts) };
  };

  return {
    site: 'quora',
    prepaintCss: QUORA_PREPAINT_CSS,
    styleId: 'webbroom-prepaint-quora',
    spaEvents: [],
    syncGates,
    scan,
    reset,
  };
}

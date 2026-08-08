import {
  fastTextHash,
  hideElementCleanly,
  restoreElement,
} from '@/core/domEngine';
import { scoreText } from '@/core/slopScorer';
import { createEmptyCounts, isFilteringPaused, sumCounts } from '@/core/storage';
import type { WebBroomSettings } from '@/core/types';
import { applySlopAction, clearSlopUiForTarget } from '@/ui/collapseStub';
import type { AdapterCallbacks, AdapterScanResult, SiteAdapter } from './types';

export function createMediumAdapter(callbacks: AdapterCallbacks = {}): SiteAdapter {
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

  const syncGates = () => {
    // Dynamic DOM-only adapter
  };

  const scan = (doc: Document, settings: WebBroomSettings): AdapterScanResult => {
    for (const el of hiddenElements) if (!el.isConnected) hiddenElements.delete(el);
    for (const el of slopTargets) if (!el.isConnected) slopTargets.delete(el);

    const counts = createEmptyCounts();
    const med = settings.sites.medium;

    if (isFilteringPaused(settings) || !med.enabled) {
      reset();
      return { counts, total: 0 };
    }

    const handled = new Set<HTMLElement>();
    const allowAuthors = new Set(settings.allowlist.authors.map((a) => a.trim().toLowerCase()));

    // 1. Membership / Get-the-app promo banners
    if (med.hideMembershipNags) {
      const nags = doc.querySelectorAll<HTMLElement>(
        '[data-testid="membership-banner"], [data-testid="promo-banner"], [aria-label*="Get the Medium app"], [class*="meteredContent"] ~ div[role="dialog"]',
      );
      for (const nag of nags) {
        trackHide(nag, 'Medium membership nag', 'ads');
        handled.add(nag);
        counts.ads++;
      }
    }

    // 2. Sidebar staff picks / recommended clutter
    if (med.hideSidebarClutter) {
      const sidebars = doc.querySelectorAll<HTMLElement>(
        'aside [data-testid="staff-picks"], aside [data-testid="who-to-follow"], [data-testid="recommended-topics"]',
      );
      for (const sb of sidebars) {
        if (handled.has(sb)) continue;
        trackHide(sb, 'Medium sidebar clutter', 'shorts');
        handled.add(sb);
        counts.shorts++;
      }
    }

    // 3. Feed preview cards (optional AI slop)
    const cards = doc.querySelectorAll<HTMLElement>('article, [data-testid="post-preview"]');
    for (const card of cards) {
      if (handled.has(card)) continue;
      const authorEl = card.querySelector<HTMLAnchorElement>('a[href*="/@"]');
      const author = (authorEl?.textContent ?? '').trim().replace(/^@/, '');
      const normAuthor = author.toLowerCase();
      const text = (card.textContent ?? '').trim();
      const signature = `med-${fastTextHash(`${normAuthor}|${text.slice(0, 300)}`)}`;
      const isAllowlisted = normAuthor.length > 0 && allowAuthors.has(normAuthor);

      if (
        !settings.aiSlop.enabled ||
        !med.filterAiSlopPosts ||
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
          reason: result.reasons[0] ?? 'AI slop article',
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

    for (const prev of Array.from(hiddenElements)) {
      if (!handled.has(prev)) {
        restoreElement(prev);
        hiddenElements.delete(prev);
      }
    }

    return { counts, total: sumCounts(counts) };
  };

  return {
    site: 'medium',
    prepaintCss: '',
    styleId: 'webbroom-prepaint-medium',
    spaEvents: [],
    syncGates,
    scan,
    reset,
  };
}

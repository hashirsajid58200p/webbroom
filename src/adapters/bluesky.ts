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

function hasExactLeafText(root: Element, pattern: RegExp): boolean {
  const nodes = root.querySelectorAll('span, div, a, p');
  for (const node of nodes) {
    if (node.children.length > 0) continue;
    const text = (node.textContent ?? '').trim();
    if (pattern.test(text)) return true;
  }
  return false;
}

export function createBlueskyAdapter(callbacks: AdapterCallbacks = {}): SiteAdapter {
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
    const bsky = settings.sites.bluesky;

    if (isFilteringPaused(settings) || !bsky.enabled) {
      reset();
      return { counts, total: 0 };
    }

    const allowAuthors = new Set(settings.allowlist.authors.map((a) => a.trim().toLowerCase()));

    // 1. Promo / Suggested feed banners & Trending sidebar modules
    const modules = doc.querySelectorAll<HTMLElement>(
      '[data-testid="trendingTopics"], [data-testid="suggestedFollows"], [data-testid="promoBanner"], aside > div',
    );
    for (const mod of modules) {
      const isPromo =
        mod.getAttribute('data-testid') === 'promoBanner' ||
        hasExactLeafText(mod, /^(?:promoted|sponsored|download the app)$/i);
      if (bsky.hidePromos && isPromo) {
        trackHide(mod, 'Bluesky promo', 'ads');
        counts.ads++;
        continue;
      }

      const isSuggested =
        mod.getAttribute('data-testid') === 'trendingTopics' ||
        mod.getAttribute('data-testid') === 'suggestedFollows' ||
        hasExactLeafText(mod, /^(?:trending|suggested for you|who to follow|discover new feeds)$/i);
      if (bsky.hideSuggested && isSuggested) {
        trackHide(mod, 'Bluesky suggested clutter', 'shorts');
        counts.shorts++;
        continue;
      }

      if (hiddenElements.has(mod)) {
        restoreElement(mod);
        hiddenElements.delete(mod);
      }
    }

    // 2. Feed posts (optional AI slop filtering)
    const posts = doc.querySelectorAll<HTMLElement>(
      '[data-testid^="feedItem"], [data-testid="postThreadItem"], article',
    );
    for (const post of posts) {
      const authorEl = post.querySelector<HTMLAnchorElement>('a[href^="/profile/"]');
      const author = (authorEl?.textContent ?? '').trim().replace(/^@/, '');
      const normAuthor = author.toLowerCase();
      const text = (post.textContent ?? '').trim();
      const signature = `bsky-${fastTextHash(`${normAuthor}|${text.slice(0, 300)}`)}`;
      const isAllowlisted = normAuthor.length > 0 && allowAuthors.has(normAuthor);

      if (
        !settings.aiSlop.enabled ||
        !bsky.filterAiSlopPosts ||
        isAllowlisted ||
        revealedSignatures.has(signature)
      ) {
        if (slopTargets.has(post)) {
          clearSlopUiForTarget(post);
          slopTargets.delete(post);
        }
        continue;
      }

      const result = scoreText(text, {
        sensitivity: settings.aiSlop.sensitivity,
        context: 'tweet',
        flagEngagementBait: true,
      });

      if (result.verdict === 'slop') {
        applySlopAction(post, {
          mode: settings.aiSlop.mode,
          signature,
          reason: result.reasons[0] ?? 'AI slop post',
          score: result.score,
          category: 'aiSlop',
          allowLabel: author ? `Allow @${author}` : undefined,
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
        slopTargets.add(post);
        counts.aiSlop++;
      } else if (slopTargets.has(post)) {
        clearSlopUiForTarget(post);
        slopTargets.delete(post);
      }
    }

    return { counts, total: sumCounts(counts) };
  };

  return {
    site: 'bluesky',
    prepaintCss: '',
    styleId: 'webbroom-prepaint-bluesky',
    spaEvents: [],
    syncGates,
    scan,
    reset,
  };
}

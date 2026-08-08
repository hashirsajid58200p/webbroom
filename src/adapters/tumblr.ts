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
  const nodes = root.querySelectorAll('span, div, a');
  for (const node of nodes) {
    if (node.children.length > 0) continue;
    const text = (node.textContent ?? '').trim();
    if (pattern.test(text)) return true;
  }
  return false;
}

export function createTumblrAdapter(callbacks: AdapterCallbacks = {}): SiteAdapter {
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
    const tumblr = settings.sites.tumblr;

    if (isFilteringPaused(settings) || !tumblr.enabled) {
      reset();
      return { counts, total: 0 };
    }

    const handled = new Set<HTMLElement>();
    const allowAuthors = new Set(settings.allowlist.authors.map((a) => a.trim().toLowerCase()));

    // 1. Sidebar recommended blogs / radar clutter
    if (tumblr.hideSidebarClutter) {
      const sidebars = doc.querySelectorAll<HTMLElement>(
        '[data-testid="recommended-blogs"], aside [aria-label*="Check out these blogs"], aside [aria-label*="Radar"]',
      );
      for (const sb of sidebars) {
        trackHide(sb, 'Tumblr sidebar clutter', 'shorts');
        handled.add(sb);
        counts.shorts++;
      }
    }

    // 2. Dashboard posts (Sponsored / Blaze + optional AI slop)
    const posts = doc.querySelectorAll<HTMLElement>('article, [data-testid="tumblr-post"]');
    for (const post of posts) {
      const isSponsored =
        post.hasAttribute('data-is-sponsored') ||
        hasExactLeafText(post, /^(?:sponsored|blazed|promoted|advertisement)$/i);
      if (tumblr.hideSponsored && isSponsored) {
        clearSlopUiForTarget(post);
        trackHide(post, 'Tumblr Sponsored / Blaze', 'ads');
        handled.add(post);
        counts.ads++;
        continue;
      }

      const authorEl = post.querySelector<HTMLAnchorElement>('header a[href]');
      const author = (authorEl?.textContent ?? '').trim();
      const normAuthor = author.toLowerCase();
      const text = (post.textContent ?? '').trim();
      const signature = `tumblr-${fastTextHash(`${normAuthor}|${text.slice(0, 300)}`)}`;
      const isAllowlisted = normAuthor.length > 0 && allowAuthors.has(normAuthor);

      if (
        !settings.aiSlop.enabled ||
        !tumblr.filterAiSlopPosts ||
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
        context: 'post',
      });

      if (result.verdict === 'slop') {
        applySlopAction(post, {
          mode: settings.aiSlop.mode,
          signature,
          reason: result.reasons[0] ?? 'AI slop post',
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
        slopTargets.add(post);
        counts.aiSlop++;
      } else if (slopTargets.has(post)) {
        clearSlopUiForTarget(post);
        slopTargets.delete(post);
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
    site: 'tumblr',
    prepaintCss: '',
    styleId: 'webbroom-prepaint-tumblr',
    spaEvents: [],
    syncGates,
    scan,
    reset,
  };
}

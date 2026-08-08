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

export const LINKEDIN_PREPAINT_CSS = `
html[data-webbroom-li-sidebar="1"] aside.scaffold-layout__aside,
html[data-webbroom-li-sidebar="1"] [data-view-name="news-module"],
html[data-webbroom-li-sidebar="1"] .news-module,
html[data-webbroom-li-sidebar="1"] .ad-banner-container {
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

function extractPostInfo(post: HTMLElement): { author: string; text: string } {
  const author = (
    post.querySelector(
      '.update-components-actor__name span[aria-hidden="true"], .update-components-actor__title span, [data-testid="actor-name"]',
    )?.textContent ?? ''
  ).trim();
  const body = (
    post.querySelector(
      '.feed-shared-update-v2__description, .update-components-text, [data-testid="post-text"]',
    )?.textContent ?? ''
  ).trim();
  return { author, text: body };
}

export function createLinkedInAdapter(callbacks: AdapterCallbacks = {}): SiteAdapter {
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
    const active = !isFilteringPaused(settings) && settings.sites.linkedin.enabled;
    applyRootGates(doc, {
      'data-webbroom-li-sidebar': active && settings.sites.linkedin.hideSidebarClutter,
    });
  };

  const scan = (doc: Document, settings: WebBroomSettings): AdapterScanResult => {
    syncGates(doc, settings);
    const counts = createEmptyCounts();
    const li = settings.sites.linkedin;

    if (isFilteringPaused(settings) || !li.enabled) {
      reset();
      return { counts, total: 0 };
    }

    const allowAuthors = new Set(settings.allowlist.authors.map((a) => a.trim().toLowerCase()));

    // 1. Sidebar news / ads / games clutter
    const sidebarNodes = doc.querySelectorAll<HTMLElement>(
      '[data-view-name="news-module"], .news-module, .ad-banner-container, aside.scaffold-layout__aside .artdeco-card',
    );
    for (const node of sidebarNodes) {
      if (li.hideSidebarClutter) {
        trackHide(node, 'LinkedIn sidebar clutter', 'ads');
      } else if (hiddenElements.has(node)) {
        restoreElement(node);
        hiddenElements.delete(node);
      }
    }

    // 2. Feed posts
    const posts = doc.querySelectorAll<HTMLElement>(
      '.feed-shared-update-v2, div[data-urn^="urn:li:activity"], [data-testid="linkedin-post"]',
    );
    for (const post of posts) {
      const outer = post.closest<HTMLElement>('[data-id]') ?? post;
      const isPromoted = hasExactLeafText(outer, /^promoted$/i);
      if (li.hidePromoted && isPromoted) {
        clearSlopUiForTarget(outer);
        trackHide(outer, 'LinkedIn Promoted', 'ads');
        counts.ads++;
        continue;
      }

      const isSuggested = hasExactLeafText(
        outer,
        /^(?:suggested|recommended for you|jobs recommended for you)$/i,
      );
      if (li.hideSuggested && isSuggested) {
        clearSlopUiForTarget(outer);
        trackHide(outer, 'LinkedIn Suggested', 'shorts');
        counts.shorts++;
        continue;
      }

      if (hiddenElements.has(outer)) {
        restoreElement(outer);
        hiddenElements.delete(outer);
      }

      // 3. Optional AI Slop Remover (opt-in)
      const { author, text } = extractPostInfo(outer);
      const normAuthor = author.toLowerCase();
      const isAllowlisted = normAuthor.length > 0 && allowAuthors.has(normAuthor);
      const signature = `li-${fastTextHash(`${normAuthor}|${text.slice(0, 300)}`)}`;

      if (
        !settings.aiSlop.enabled ||
        !li.filterAiSlopPosts ||
        isAllowlisted ||
        revealedSignatures.has(signature)
      ) {
        if (slopTargets.has(outer)) {
          clearSlopUiForTarget(outer);
          slopTargets.delete(outer);
        }
        continue;
      }

      const result = scoreText(text, {
        sensitivity: settings.aiSlop.sensitivity,
        context: 'post',
        flagEngagementBait: true,
      });

      if (result.verdict === 'slop') {
        applySlopAction(outer, {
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
        slopTargets.add(outer);
        counts.aiSlop++;
      } else if (slopTargets.has(outer)) {
        clearSlopUiForTarget(outer);
        slopTargets.delete(outer);
      }
    }

    return { counts, total: sumCounts(counts) };
  };

  return {
    site: 'linkedin',
    prepaintCss: LINKEDIN_PREPAINT_CSS,
    styleId: 'webbroom-prepaint-linkedin',
    spaEvents: [],
    syncGates,
    scan,
    reset,
  };
}

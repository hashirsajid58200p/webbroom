import {
  applyRootGates,
  fastTextHash,
  hideElementCleanly,
  restoreElement,
} from '@/core/domEngine';
import { scoreText } from '@/core/slopScorer';
import { createEmptyCounts, isFilteringPaused } from '@/core/storage';
import type { WebBroomSettings } from '@/core/types';
import { applySlopAction, clearSlopUiForTarget } from '@/ui/collapseStub';
import type { AdapterCallbacks, AdapterScanResult, SiteAdapter } from './types';

export const X_PREPAINT_CSS = `
html[data-webbroom-x-wtf="1"] aside[aria-label="Who to follow"],
html[data-webbroom-x-wtf="1"] [aria-label="Who to follow"] {
  display: none !important;
}

html[data-webbroom-x-trending="1"] [aria-label="Timeline: Trending now"],
html[data-webbroom-x-trending="1"] [aria-label*="What’s happening"],
html[data-webbroom-x-trending="1"] [aria-label*="What's happening"],
html[data-webbroom-x-trending="1"] [aria-label*="Today's News"] {
  display: none !important;
}
`;

function normalizeHandle(raw: string): string {
  return raw.trim().replace(/^@/, '').toLowerCase();
}

function isPromotedTweet(article: HTMLElement): boolean {
  const tweetBody = article.querySelector('[data-testid="tweetText"]');
  const spans = article.querySelectorAll('span');
  for (const span of spans) {
    if (tweetBody && tweetBody.contains(span)) continue;
    if (span.children.length > 0) continue;
    const text = (span.textContent ?? '').trim();
    if (text === 'Ad' || text === 'Promoted' || text === 'Promoted by') {
      return true;
    }
  }
  return article.querySelector('[data-testid="placementTracking"]') !== null;
}

function extractTweetMetadata(article: HTMLElement): {
  handle: string;
  tweetUrl: string;
  text: string;
  isReply: boolean;
} {
  let handle = '';
  const userNameEl = article.querySelector('[data-testid="User-Name"]');
  if (userNameEl) {
    const handleMatch = /@([A-Za-z0-9_]{1,30})/.exec(userNameEl.textContent ?? '');
    if (handleMatch?.[1]) {
      handle = handleMatch[1];
    } else {
      const profileLink = userNameEl.querySelector<HTMLAnchorElement>('a[href^="/"]');
      const hrefPath = profileLink?.getAttribute('href')?.replace(/^\//, '').split('/')[0];
      if (hrefPath) handle = hrefPath;
    }
  }

  const statusLink = article.querySelector<HTMLAnchorElement>('a[href*="/status/"]');
  const tweetUrl = statusLink?.getAttribute('href') ?? '';

  const text = (article.querySelector('[data-testid="tweetText"]')?.textContent ?? '').trim();

  const pathname = article.ownerDocument.defaultView?.location?.pathname ?? '';
  const isReply =
    pathname.includes('/status/') ||
    /\breplying to\b/i.test(article.textContent?.slice(0, 200) ?? '');

  return { handle, tweetUrl, text, isReply };
}

export function createXAdapter(callbacks: AdapterCallbacks = {}): SiteAdapter {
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
    const active = !isFilteringPaused(settings) && settings.sites.x.enabled;
    applyRootGates(doc, {
      'data-webbroom-x-wtf': active && settings.sites.x.hideWhoToFollow,
      'data-webbroom-x-trending': active && settings.sites.x.hideWhatsHappening,
    });
  };

  const scan = (doc: Document, settings: WebBroomSettings): AdapterScanResult => {
    syncGates(doc, settings);
    const counts = createEmptyCounts();
    const x = settings.sites.x;

    if (isFilteringPaused(settings) || !x.enabled) {
      reset();
      return { counts, total: 0 };
    }

    const allowAuthors = new Set(settings.allowlist.authors.map(normalizeHandle));

    // 1. Sidebar focus clutter
    const wtfNodes = doc.querySelectorAll<HTMLElement>(
      'aside[aria-label="Who to follow"], [aria-label="Who to follow"]',
    );
    for (const node of wtfNodes) {
      if (x.hideWhoToFollow) {
        trackHide(node, 'Who to follow', 'ads');
      } else if (hiddenElements.has(node)) {
        restoreElement(node);
        hiddenElements.delete(node);
      }
    }

    const trendNodes = doc.querySelectorAll<HTMLElement>(
      '[aria-label="Timeline: Trending now"], [aria-label*="What’s happening"], [aria-label*="What\'s happening"], [aria-label*="Today\'s News"]',
    );
    for (const node of trendNodes) {
      if (x.hideWhatsHappening) {
        trackHide(node, "What's happening", 'ads');
      } else if (hiddenElements.has(node)) {
        restoreElement(node);
        hiddenElements.delete(node);
      }
    }

    // 2. Tweets inside virtualized `[data-testid="cellInnerDiv"]` containers
    const tweets = doc.querySelectorAll<HTMLElement>('article[data-testid="tweet"]');
    for (const article of tweets) {
      const cell = article.closest<HTMLElement>('[data-testid="cellInnerDiv"]');
      const { handle, tweetUrl, text, isReply } = extractTweetMetadata(article);
      const normHandle = normalizeHandle(handle);
      const signature = `x-${fastTextHash(`${tweetUrl}|${normHandle}|${text}`)}`;

      // CRITICAL: Detect virtualized DOM recycling and clear stale state before re-evaluating
      if (article.dataset.webbroomSignature && article.dataset.webbroomSignature !== signature) {
        clearSlopUiForTarget(article);
        slopTargets.delete(article);
        if (cell && hiddenElements.has(cell)) {
          restoreElement(cell);
          hiddenElements.delete(cell);
        }
        if (hiddenElements.has(article)) {
          restoreElement(article);
          hiddenElements.delete(article);
        }
      }
      article.dataset.webbroomSignature = signature;

      // Promoted / Ad tweets
      if (isPromotedTweet(article)) {
        if (x.hidePromoted) {
          clearSlopUiForTarget(article);
          const targetToHide = cell ?? article;
          trackHide(targetToHide, 'Promoted tweet', 'ads');
          counts.ads++;
          continue;
        }
      }

      // Restore promoted cell if toggled off or recycled into an organic tweet
      if (cell && hiddenElements.has(cell)) {
        restoreElement(cell);
        hiddenElements.delete(cell);
      }

      const isAllowlisted = normHandle.length > 0 && allowAuthors.has(normHandle);
      const filteringEnabledForNode =
        settings.aiSlop.enabled &&
        (isReply
          ? x.filterAiReplies || x.filterAiSlopTweets
          : x.filterAiSlopTweets || x.filterEngagementBait);

      if (!filteringEnabledForNode || isAllowlisted || revealedSignatures.has(signature)) {
        if (slopTargets.has(article)) {
          clearSlopUiForTarget(article);
          slopTargets.delete(article);
        }
        continue;
      }

      const result = scoreText(text, {
        sensitivity: settings.aiSlop.sensitivity,
        context: isReply ? 'comment' : 'tweet',
        flagBotReplies: isReply && x.filterAiReplies,
        flagEngagementBait: x.filterEngagementBait,
      });

      const onlyBait =
        result.matches.length > 0 &&
        result.matches.every((m) => m.category === 'engagement-bait');
      const shouldFlag =
        result.verdict === 'slop' &&
        (onlyBait ? x.filterEngagementBait : x.filterAiSlopTweets || (isReply && x.filterAiReplies));

      if (shouldFlag) {
        applySlopAction(article, {
          mode: settings.aiSlop.mode,
          signature,
          reason: result.reasons[0] ?? 'AI / engagement bait',
          score: result.score,
          category: 'aiSlop',
          allowLabel: handle ? `Allow @${handle}` : undefined,
          // Keep virtualized cell intact in collapse/badge modes; only hide cell in hide mode if needed
          hideContainer: article,
          onShowAnyway: () => {
            revealedSignatures.add(signature);
            callbacks.onRequestRescan?.();
          },
          onAllow: normHandle
            ? () => {
                callbacks.onAllowAuthor?.(normHandle);
                callbacks.onRequestRescan?.();
              }
            : undefined,
        });
        slopTargets.add(article);
        counts.aiSlop++;
      } else if (slopTargets.has(article)) {
        clearSlopUiForTarget(article);
        slopTargets.delete(article);
      }
    }

    const total =
      counts.shorts +
      counts.watched +
      counts.aiOverview +
      counts.aiSlop +
      counts.ads +
      counts.domains;

    return { counts, total };
  };

  return {
    site: 'x',
    prepaintCss: X_PREPAINT_CSS,
    styleId: 'webbroom-prepaint-x',
    spaEvents: [],
    syncGates,
    scan,
    reset,
  };
}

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

export const REDDIT_PREPAINT_CSS = `
html[data-webbroom-reddit-ads="1"] shreddit-ad-post,
html[data-webbroom-reddit-ads="1"] shreddit-comments-page-ad,
html[data-webbroom-reddit-ads="1"] [data-testid="promoted-post"],
html[data-webbroom-reddit-ads="1"] .thing.promoted,
html[data-webbroom-reddit-ads="1"] .promotedlink {
  display: none !important;
}
`;

function normalizeAuthor(raw: string): string {
  return raw.trim().replace(/^u\//i, '').toLowerCase();
}

function extractPostInfo(post: HTMLElement): { author: string; text: string } {
  // Modern sh.reddit web component
  if (post.tagName === 'SHREDDIT-POST') {
    const author =
      post.getAttribute('author') ||
      post.querySelector('[slot="authorName"], a[href*="/user/"]')?.textContent ||
      '';
    const title =
      post.getAttribute('post-title') ||
      post.querySelector('[slot="title"], h1, h2, h3')?.textContent ||
      '';
    const body =
      post.querySelector('[slot="text-body"], [data-click-id="text"], .md')?.textContent ||
      '';
    return { author: author.trim(), text: `${title}\n${body}`.trim() };
  }

  // Classic old.reddit.com `.thing.link`
  const author = post.querySelector('.author')?.textContent ?? '';
  const title = post.querySelector('a.title')?.textContent ?? '';
  const body = post.querySelector('.expando .md, .usertext-body')?.textContent ?? '';
  return { author: author.trim(), text: `${title}\n${body}`.trim() };
}

function extractCommentInfo(comment: HTMLElement): { author: string; text: string } {
  if (comment.tagName === 'SHREDDIT-COMMENT') {
    const author =
      comment.getAttribute('author') ||
      comment.querySelector('a[href*="/user/"]')?.textContent ||
      '';
    const body =
      comment.querySelector('[slot="comment"], [id$="-comment-rtjson-content"], .md')
        ?.textContent ?? '';
    return { author: author.trim(), text: body.trim() };
  }

  // Classic old.reddit.com `.thing.comment`
  const author = comment.querySelector(':scope > .entry .author, .author')?.textContent ?? '';
  const body =
    comment.querySelector(':scope > .entry .usertext-body .md, .usertext-body')?.textContent ?? '';
  return { author: author.trim(), text: body.trim() };
}

export function createRedditAdapter(callbacks: AdapterCallbacks = {}): SiteAdapter {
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
    const active = !isFilteringPaused(settings) && settings.sites.reddit.enabled;
    applyRootGates(doc, {
      'data-webbroom-reddit-ads': active && settings.sites.reddit.hidePromoted,
    });
  };

  const scan = (doc: Document, settings: WebBroomSettings): AdapterScanResult => {
    syncGates(doc, settings);
    const counts = createEmptyCounts();
    const r = settings.sites.reddit;

    if (isFilteringPaused(settings) || !r.enabled) {
      reset();
      return { counts, total: 0 };
    }

    const allowAuthors = new Set(settings.allowlist.authors.map(normalizeAuthor));

    // 1. Promoted posts & ads (sh.reddit + old.reddit)
    const promos = doc.querySelectorAll<HTMLElement>(
      'shreddit-ad-post, shreddit-comments-page-ad, [data-testid="promoted-post"], .thing.promoted, .promotedlink',
    );
    for (const promo of promos) {
      const container = promo.closest<HTMLElement>('article') ?? promo;
      if (r.hidePromoted) {
        trackHide(container, 'Promoted post', 'ads');
        counts.ads++;
      } else if (hiddenElements.has(container)) {
        restoreElement(container);
        hiddenElements.delete(container);
      }
    }

    // 2. Feed posts (`shreddit-post` + `old.reddit` `.thing.link`)
    const posts = doc.querySelectorAll<HTMLElement>('shreddit-post, .thing.link:not(.promoted)');
    for (const post of posts) {
      const { author, text } = extractPostInfo(post);
      const normAuthor = normalizeAuthor(author);
      const isAllowlisted = normAuthor.length > 0 && allowAuthors.has(normAuthor);
      const signature = `rd-post-${fastTextHash(`${normAuthor}|${text.slice(0, 300)}`)}`;

      if (
        !settings.aiSlop.enabled ||
        !r.filterAiSlopPosts ||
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
        const displayAuthor = author ? (author.startsWith('u/') ? author : `u/${author}`) : '';
        applySlopAction(post, {
          mode: settings.aiSlop.mode,
          signature,
          reason: result.reasons[0] ?? 'AI slop post',
          score: result.score,
          category: 'aiSlop',
          allowLabel: displayAuthor ? `Whitelist ${displayAuthor}` : undefined,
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

    // 3. Comments (`shreddit-comment` + `old.reddit` `.thing.comment`)
    const comments = doc.querySelectorAll<HTMLElement>('shreddit-comment, .thing.comment');
    for (const comment of comments) {
      const { author, text } = extractCommentInfo(comment);
      const normAuthor = normalizeAuthor(author);
      const isAllowlisted = normAuthor.length > 0 && allowAuthors.has(normAuthor);
      const signature = `rd-cmt-${fastTextHash(`${normAuthor}|${text.slice(0, 300)}`)}`;

      if (
        !settings.aiSlop.enabled ||
        (!r.filterAiSlopComments && !r.collapseLowSignalComments) ||
        isAllowlisted ||
        revealedSignatures.has(signature)
      ) {
        if (slopTargets.has(comment)) {
          clearSlopUiForTarget(comment);
          slopTargets.delete(comment);
        }
        continue;
      }

      const result = scoreText(text, {
        sensitivity: settings.aiSlop.sensitivity,
        context: 'comment',
        flagBotReplies: r.collapseLowSignalComments,
      });

      const isBotReply = result.matches.some((m) => m.category === 'bot-reply');
      const shouldFlag =
        result.verdict === 'slop' &&
        ((isBotReply && r.collapseLowSignalComments) || (!isBotReply && r.filterAiSlopComments));

      if (shouldFlag) {
        const displayAuthor = author ? (author.startsWith('u/') ? author : `u/${author}`) : '';
        applySlopAction(comment, {
          mode: settings.aiSlop.mode,
          signature,
          reason: result.reasons[0] ?? 'Low-signal / AI comment',
          score: result.score,
          category: 'aiSlop',
          allowLabel: displayAuthor ? `Whitelist ${displayAuthor}` : undefined,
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
        slopTargets.add(comment);
        counts.aiSlop++;
      } else if (slopTargets.has(comment)) {
        clearSlopUiForTarget(comment);
        slopTargets.delete(comment);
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
    site: 'reddit',
    prepaintCss: REDDIT_PREPAINT_CSS,
    styleId: 'webbroom-prepaint-reddit',
    spaEvents: [],
    syncGates,
    scan,
    reset,
  };
}

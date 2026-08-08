import {
  applyRootGates,
  fastTextHash,
  hideElementCleanly,
  restoreElement,
} from '@/core/domEngine';
import { scoreText } from '@/core/slopScorer';
import { createEmptyCounts, isFilteringPaused, isHostAllowlisted } from '@/core/storage';
import type { WebBroomSettings } from '@/core/types';
import { getShortsRedirectUrl } from '@/core/urlCleaner';
import { applySlopAction, clearSlopUiForTarget } from '@/ui/collapseStub';
import type { AdapterCallbacks, AdapterScanResult, SiteAdapter } from './types';

export const YOUTUBE_PREPAINT_CSS = `
html[data-webbroom-yt-shorts="1"] ytd-reel-shelf-renderer,
html[data-webbroom-yt-shorts="1"] ytd-rich-section-renderer:has(a[href*="/shorts/"]),
html[data-webbroom-yt-shorts="1"] grid-shelf-view-model:has(a[href*="/shorts/"]),
html[data-webbroom-yt-shorts="1"] ytd-rich-item-renderer:has(a[href*="/shorts/"]),
html[data-webbroom-yt-shorts="1"] ytd-video-renderer:has(a[href*="/shorts/"]),
html[data-webbroom-yt-shorts="1"] ytd-guide-entry-renderer:has(a[title="Shorts"]),
html[data-webbroom-yt-shorts="1"] ytd-mini-guide-entry-renderer:has(a[title="Shorts"]),
html[data-webbroom-yt-shorts="1"] yt-tab-shape[tab-title="Shorts"],
html[data-webbroom-yt-shorts="1"] [is-shorts] {
  display: none !important;
}

html[data-webbroom-yt-mixes="1"] ytd-radio-renderer,
html[data-webbroom-yt-mixes="1"] ytd-compact-radio-renderer {
  display: none !important;
}

html[data-webbroom-yt-ads="1"] ytd-ad-slot-renderer,
html[data-webbroom-yt-ads="1"] ad-slot-renderer,
html[data-webbroom-yt-ads="1"] ytd-in-feed-ad-layout-renderer,
html[data-webbroom-yt-ads="1"] ytd-promoted-sparkles-web-renderer,
html[data-webbroom-yt-ads="1"] ytd-promoted-video-renderer,
html[data-webbroom-yt-ads="1"] ytd-companion-slot-renderer,
html[data-webbroom-yt-ads="1"] ytd-action-companion-ad-renderer,
html[data-webbroom-yt-ads="1"] ytd-image-companion-ad-renderer,
html[data-webbroom-yt-ads="1"] ytd-player-legacy-desktop-watch-ads-renderer,
html[data-webbroom-yt-ads="1"] ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"],
html[data-webbroom-yt-ads="1"] yt-mealbar-promo-renderer,
html[data-webbroom-yt-ads="1"] ytd-merch-shelf-renderer,
html[data-webbroom-yt-ads="1"] ytd-banner-promo-renderer,
html[data-webbroom-yt-ads="1"] ytd-statement-banner-renderer,
html[data-webbroom-yt-ads="1"] ytd-masthead-ad-v3-renderer,
html[data-webbroom-yt-ads="1"] #player-ads,
html[data-webbroom-yt-ads="1"] .ytp-ad-overlay-container,
html[data-webbroom-yt-ads="1"] .ytp-ad-message-container,
html[data-webbroom-yt-ads="1"] ytd-enforcement-message-view-model,
html[data-webbroom-yt-ads="1"] tp-yt-paper-dialog:has(ytd-enforcement-message-view-model) {
  display: none !important;
}

.webbroom-yt-hide-channel {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(13, 13, 16, 0.88);
  color: #D4D4D8;
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  font-size: 11px;
  font-weight: 500;
  padding: 2px 7px;
  border-radius: 5px;
  margin-left: 8px;
  cursor: pointer;
  opacity: 0.72;
  transition: opacity 120ms ease, border-color 120ms ease;
}
.webbroom-yt-hide-channel:hover,
.webbroom-yt-hide-channel:focus-visible {
  opacity: 1;
  border-color: #22C55E;
  outline: none;
}
`;

const VIDEO_CARD_SELECTOR = [
  'ytd-rich-item-renderer',
  'ytd-video-renderer',
  'ytd-grid-video-renderer',
  'ytd-compact-video-renderer',
].join(', ');

const SHELF_SELECTOR = [
  'ytd-reel-shelf-renderer',
  'ytd-rich-section-renderer',
  'grid-shelf-view-model',
  'ytd-shelf-renderer',
].join(', ');

function getYouTubePageKind(doc: Document): 'home' | 'search' | 'subscriptions' | 'protected' | 'other' {
  const pathname = doc.defaultView?.location?.pathname ?? '/';
  if (pathname === '/' || pathname === '/feed/explore') return 'home';
  if (pathname.startsWith('/results')) return 'search';
  if (pathname.startsWith('/feed/subscriptions')) return 'subscriptions';
  if (pathname.startsWith('/playlist') || pathname.startsWith('/feed/history')) return 'protected';
  return 'other';
}

function getWatchedPercent(card: HTMLElement): number {
  const progress = card.querySelector<HTMLElement>(
    'ytd-thumbnail-overlay-resume-playback-renderer #progress, #progress',
  );
  if (progress) {
    const rawWidth = progress.style.width || progress.getAttribute('style') || '';
    const match = /(\d+(?:\.\d+)?)%/.exec(rawWidth);
    if (match?.[1]) {
      return parseFloat(match[1]);
    }
  }

  const badge = card.querySelector(
    'ytd-thumbnail-overlay-playback-status-renderer, [overlay-style="WATCHED"]',
  );
  if (badge && /\bwatched\b/i.test(badge.textContent ?? '')) {
    return 100;
  }
  return 0;
}

function extractTitle(card: HTMLElement): string {
  const el = card.querySelector('#video-title, a#video-title-link, h3 a, [id="video-title"]');
  return (el?.getAttribute('title') || el?.textContent || '').trim();
}

function extractChannel(card: HTMLElement): string {
  const el = card.querySelector(
    'ytd-channel-name a, ytd-channel-name #text, #channel-name a, #channel-name #text, .ytd-channel-name a',
  );
  return (el?.textContent ?? '').trim();
}

function isClickbaitTitle(title: string): { flagged: boolean; reason: string; score: number } {
  if (!title || title.length < 18) {
    return { flagged: false, reason: '', score: 0 };
  }

  const letters = title.replace(/[^A-Za-z]/g, '');
  const upperLetters = letters.replace(/[^A-Z]/g, '');
  const upperRatio = letters.length >= 14 ? upperLetters.length / letters.length : 0;
  const hasAggressivePunct = /(?:!{2,}|\?{2,}|!\?|!\s*!)/.test(title);
  const hasShockHook = /\b(?:YOU WON['’]?T BELIEVE|SHOCKING|INSANE|DESTROYED|EXPOSED|GONE WRONG|WATCH BEFORE DELETED|STOP DOING THIS)\b/i.test(
    title,
  );

  let score = 0;
  const reasons: string[] = [];
  if (upperRatio >= 0.65) {
    score += 40;
    reasons.push('ALL-CAPS clickbait title');
  }
  if (hasAggressivePunct) {
    score += 24;
    reasons.push('aggressive punctuation');
  }
  if (hasShockHook) {
    score += 32;
    reasons.push('clickbait shock phrase');
  }

  if (score >= 56) {
    return { flagged: true, reason: reasons[0] ?? 'Clickbait title', score: Math.min(100, score) };
  }
  return { flagged: false, reason: '', score };
}

export function createYouTubeAdapter(callbacks: AdapterCallbacks = {}): SiteAdapter {
  const revealedSignatures = new Set<string>();
  const hiddenElements = new Set<HTMLElement>();
  const slopTargets = new Set<HTMLElement>();
  const adMutedVideos = new WeakMap<HTMLVideoElement, boolean>();
  const boundVideos = new WeakSet<HTMLVideoElement>();
  let activeAdWatcher: ReturnType<typeof setInterval> | null = null;

  const stopAdWatcher = () => {
    if (activeAdWatcher !== null) {
      clearInterval(activeAdWatcher);
      activeAdWatcher = null;
    }
  };

  const pruneDisconnected = () => {
    for (const el of hiddenElements) {
      if (!el.isConnected) hiddenElements.delete(el);
    }
    for (const el of slopTargets) {
      if (!el.isConnected) slopTargets.delete(el);
    }
  };

  const restoreVideoMuteIfNeeded = (doc: Document) => {
    stopAdWatcher();
    const mainVideo = doc.querySelector<HTMLVideoElement>(
      '.html5-video-player video, video.html5-main-video',
    );
    if (mainVideo) {
      if (adMutedVideos.has(mainVideo)) {
        const prevMuted = adMutedVideos.get(mainVideo) ?? false;
        mainVideo.muted = prevMuted;
        adMutedVideos.delete(mainVideo);
      }
      try {
        if (mainVideo.playbackRate !== 1) mainVideo.playbackRate = 1;
      } catch {
        // Ignore playbackRate restore failure
      }
    }
  };

  const findActiveAdPlayer = (doc: Document): HTMLElement | null => {
    const direct = doc.querySelector<HTMLElement>(
      '.html5-video-player.ad-showing, .html5-video-player.ad-interrupting',
    );
    if (direct) return direct;
    const adOverlay = doc.querySelector<HTMLElement>(
      '.ytp-ad-player-overlay-layout, .ytp-ad-player-overlay, .ytp-ad-badge, .ytp-skip-ad-button, .ytp-ad-skip-button-modern',
    );
    if (adOverlay) {
      const style = doc.defaultView?.getComputedStyle(adOverlay);
      if (!style || (style.display !== 'none' && style.visibility !== 'hidden')) {
        return adOverlay.closest<HTMLElement>('.html5-video-player');
      }
    }
    return null;
  };

  const trySkipActiveYouTubeAd = (doc: Document): boolean => {
    let skipped = false;
    const skipBtn = doc.querySelector<HTMLButtonElement>(
      '.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern, [id^="skip-button"] button',
    );
    if (skipBtn) {
      skipBtn.click();
      skipped = true;
    }

    const player = findActiveAdPlayer(doc);
    const video = player?.querySelector<HTMLVideoElement>('video');
    if (player && video) {
      if (!adMutedVideos.has(video)) {
        adMutedVideos.set(video, video.muted);
      }
      video.muted = true;
      if (Number.isFinite(video.duration) && video.duration > 0) {
        if (video.currentTime < video.duration - 0.1) {
          try {
            video.currentTime = video.duration;
          } catch {
            // Ignore media seek errors on buffered ad segments
          }
        }
        skipped = true;
      } else {
        try {
          video.playbackRate = 16;
        } catch {
          // Ignore playbackRate restriction
        }
        skipped = true;
      }
      return skipped;
    }

    restoreVideoMuteIfNeeded(doc);
    return skipped;
  };

  const trackHide = (el: HTMLElement, reason: string, category: string) => {
    hideElementCleanly(el, reason, category);
    hiddenElements.add(el);
  };

  const resetFeedItems = (doc: Document) => {
    for (const el of Array.from(hiddenElements)) {
      if (el.dataset.webbroomCategory !== 'ads') {
        restoreElement(el);
        hiddenElements.delete(el);
      }
    }
    for (const el of slopTargets) {
      clearSlopUiForTarget(el);
    }
    slopTargets.clear();
    doc.querySelectorAll('[data-webbroom-ui="hide-channel"]').forEach((n) => n.remove());
  };

  const reset = (doc: Document) => {
    restoreVideoMuteIfNeeded(doc);
    for (const el of hiddenElements) {
      restoreElement(el);
    }
    hiddenElements.clear();

    for (const el of slopTargets) {
      clearSlopUiForTarget(el);
    }
    slopTargets.clear();

    doc.querySelectorAll('[data-webbroom-ui="hide-channel"]').forEach((n) => n.remove());
  };

  const syncGates = (doc: Document, settings: WebBroomSettings) => {
    const active = !isFilteringPaused(settings) && settings.sites.youtube.enabled;
    const href = doc.defaultView?.location?.href ?? '';
    const ytAdBlockOn =
      !isFilteringPaused(settings) &&
      settings.adBlock.enabled &&
      !(href && isHostAllowlisted(href, settings.adBlock.allowlistedSites));
    applyRootGates(doc, {
      'data-webbroom-yt-shorts': active && settings.sites.youtube.hideShorts,
      'data-webbroom-yt-mixes': active && settings.sites.youtube.hideMixes,
      'data-webbroom-yt-ads': ytAdBlockOn,
    });
    doc.documentElement?.setAttribute(
      'data-webbroom-yt-adskip',
      ytAdBlockOn && settings.adBlock.youtubeAdSkip ? '1' : '0',
    );
  };

  const handleNavigation = (doc: Document, settings: WebBroomSettings) => {
    syncGates(doc, settings);
    const active = !isFilteringPaused(settings) && settings.sites.youtube.enabled;
    if (!active || !settings.sites.youtube.redirectShorts) return;

    const href = doc.defaultView?.location?.href;
    if (!href) return;
    const redirectUrl = getShortsRedirectUrl(href);
    if (redirectUrl && redirectUrl !== href) {
      callbacks.onRedirect?.(redirectUrl);
    }
  };

  const scan = (doc: Document, settings: WebBroomSettings): AdapterScanResult => {
    syncGates(doc, settings);
    pruneDisconnected();
    const counts = createEmptyCounts();
    const yt = settings.sites.youtube;

    if (isFilteringPaused(settings)) {
      reset(doc);
      return { counts, total: 0 };
    }

    const href = doc.defaultView?.location?.href ?? '';
    const ytAdBlockOn =
      settings.adBlock.enabled &&
      !(href && isHostAllowlisted(href, settings.adBlock.allowlistedSites));

    // 0. YouTube Ad Slots & event-driven video ad skip (runs independently of Shorts/Feed toggle)
    if (ytAdBlockOn) {
      const adSlots = doc.querySelectorAll<HTMLElement>(
        'ytd-ad-slot-renderer, ad-slot-renderer, ytd-in-feed-ad-layout-renderer, ytd-promoted-sparkles-web-renderer, ytd-promoted-video-renderer, ytd-companion-slot-renderer, ytd-action-companion-ad-renderer, ytd-image-companion-ad-renderer, ytd-player-legacy-desktop-watch-ads-renderer, ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"], yt-mealbar-promo-renderer, ytd-merch-shelf-renderer, ytd-banner-promo-renderer, ytd-masthead-ad-v3-renderer, #player-ads',
      );
      for (const adSlot of adSlots) {
        const container = adSlot.closest<HTMLElement>('ytd-rich-item-renderer') ?? adSlot;
        trackHide(container, 'YouTube ad slot', 'ads');
        counts.ads++;
      }

      if (settings.adBlock.youtubeAdSkip) {
        const mainVideo = doc.querySelector<HTMLVideoElement>(
          '.html5-video-player video, video.html5-main-video',
        );
        if (mainVideo && !boundVideos.has(mainVideo)) {
          boundVideos.add(mainVideo);
          const onVideoTick = () => {
            if (doc.documentElement?.getAttribute('data-webbroom-yt-adskip') !== '0') {
              trySkipActiveYouTubeAd(doc);
            }
          };
          mainVideo.addEventListener('loadedmetadata', onVideoTick);
          mainVideo.addEventListener('durationchange', onVideoTick);
          mainVideo.addEventListener('play', onVideoTick);
          mainVideo.addEventListener('timeupdate', onVideoTick);
        }

        if (trySkipActiveYouTubeAd(doc)) {
          counts.ads++;
          if (activeAdWatcher === null && findActiveAdPlayer(doc)) {
            activeAdWatcher = setInterval(() => {
              if (
                doc.documentElement?.getAttribute('data-webbroom-yt-adskip') === '0' ||
                !findActiveAdPlayer(doc)
              ) {
                restoreVideoMuteIfNeeded(doc);
                return;
              }
              trySkipActiveYouTubeAd(doc);
            }, 200);
          }
        }

        // Dismiss YouTube anti-adblock enforcement modal & resume paused playback
        const enforcementNodes = doc.querySelectorAll<HTMLElement>(
          'ytd-enforcement-message-view-model, tp-yt-paper-dialog',
        );
        let dismissedEnforcement = false;
        for (const node of enforcementNodes) {
          const isEnforcement =
            node.tagName === 'YTD-ENFORCEMENT-MESSAGE-VIEW-MODEL' ||
            node.querySelector('ytd-enforcement-message-view-model') !== null ||
            /ad\s*blockers?\s+(?:are\s+not\s+allowed|violate\s+youtube)/i.test(
              node.textContent ?? '',
            );
          if (!isEnforcement) continue;
          const dialog = node.closest<HTMLElement>('tp-yt-paper-dialog') ?? node;
          trackHide(dialog, 'YouTube adblock enforcement modal', 'ads');
          dismissedEnforcement = true;
          counts.ads++;
        }
        if (dismissedEnforcement) {
          const backdrops = doc.querySelectorAll<HTMLElement>('tp-yt-iron-overlay-backdrop');
          for (const bd of backdrops) {
            trackHide(bd, 'YouTube enforcement backdrop', 'ads');
          }
          const mainVideo = doc.querySelector<HTMLVideoElement>('video.html5-main-video');
          if (mainVideo && mainVideo.paused) {
            void mainVideo.play?.().catch(() => {});
          }
        }
      } else {
        restoreVideoMuteIfNeeded(doc);
      }
    } else {
      restoreVideoMuteIfNeeded(doc);
      for (const el of Array.from(hiddenElements)) {
        if (el.dataset.webbroomCategory === 'ads') {
          restoreElement(el);
          hiddenElements.delete(el);
        }
      }
    }

    if (!yt.enabled) {
      resetFeedItems(doc);
      return { counts, total: counts.ads };
    }

    // Check redirect on current URL if landed directly on /shorts/<id>
    if (yt.redirectShorts && href) {
      const targetUrl = getShortsRedirectUrl(href);
      if (targetUrl && targetUrl !== href) {
        callbacks.onRedirect?.(targetUrl);
      }
    }

    const allowChannels = new Set(settings.allowlist.channels.map((c) => c.toLowerCase()));
    const blockedChannels = new Set(yt.blockedChannels.map((c) => c.toLowerCase()));
    const blockedKeywords = yt.blockedKeywords.map((k) => k.toLowerCase()).filter(Boolean);

    // 1. Hide Shorts nav links & channel tab
    if (yt.hideShorts) {
      const navShorts = doc.querySelectorAll<HTMLElement>(
        'ytd-guide-entry-renderer, ytd-mini-guide-entry-renderer, yt-tab-shape[tab-title="Shorts"]',
      );
      for (const node of navShorts) {
        const isShortsNav =
          node.getAttribute('tab-title') === 'Shorts' ||
          node.querySelector('a[title="Shorts"], a[href="/shorts"]') !== null;
        if (isShortsNav) {
          trackHide(node, 'Shorts navigation', 'shorts');
        }
      }
    }

    // 2. Shelves (Shorts shelves, Playables, Breaking News)
    const shelves = doc.querySelectorAll<HTMLElement>(SHELF_SELECTOR);
    for (const shelf of shelves) {
      const heading = (
        shelf.querySelector('#title, h2, [id="title-text"]')?.textContent ?? ''
      )
        .trim()
        .toLowerCase();
      const hasShorts =
        shelf.tagName === 'YTD-REEL-SHELF-RENDERER' ||
        shelf.hasAttribute('is-shorts') ||
        shelf.querySelector('a[href*="/shorts/"], [is-shorts]') !== null ||
        heading === 'shorts';

      if (yt.hideShorts && hasShorts) {
        trackHide(shelf, 'Shorts shelf', 'shorts');
        counts.shorts++;
        continue;
      }

      const isPlayables =
        heading.includes('playable') || shelf.querySelector('a[href*="/playables"]') !== null;
      if (yt.hidePlayables && isPlayables) {
        trackHide(shelf, 'Playables shelf', 'ads');
        counts.ads++;
        continue;
      }

      const isNews =
        shelf.hasAttribute('is-news') ||
        heading.includes('breaking news') ||
        heading.includes('latest youtube posts');
      if (yt.hideBreakingNews && isNews) {
        trackHide(shelf, 'News shelf', 'ads');
        counts.ads++;
        continue;
      }

      if (hiddenElements.has(shelf)) {
        restoreElement(shelf);
        hiddenElements.delete(shelf);
      }
    }

    // 3. Mixes / Radio cards
    const mixCards = doc.querySelectorAll<HTMLElement>('ytd-radio-renderer, ytd-compact-radio-renderer');
    for (const mix of mixCards) {
      if (yt.hideMixes) {
        trackHide(mix, 'YouTube Mix', 'ads');
        counts.ads++;
      } else if (hiddenElements.has(mix)) {
        restoreElement(mix);
        hiddenElements.delete(mix);
      }
    }

    // 4. Individual Video Cards
    const pageKind = getYouTubePageKind(doc);
    const hideWatchedHere =
      (pageKind === 'home' && yt.hideWatchedHome) ||
      (pageKind === 'search' && yt.hideWatchedSearch) ||
      (pageKind === 'subscriptions' && yt.hideWatchedSubscriptions);

    const cards = doc.querySelectorAll<HTMLElement>(VIDEO_CARD_SELECTOR);
    for (const card of cards) {
      // Skip if inside an already hidden shelf
      if (card.closest('[data-webbroom-hidden]') && card.closest('[data-webbroom-hidden]') !== card) {
        continue;
      }

      // Shorts video item
      const isShortCard =
        card.hasAttribute('is-shorts') ||
        card.querySelector('a[href*="/shorts/"], [overlay-style="SHORTS"]') !== null;
      if (yt.hideShorts && isShortCard) {
        clearSlopUiForTarget(card);
        trackHide(card, 'YouTube Short', 'shorts');
        counts.shorts++;
        continue;
      }

      // Mix video item
      const isMixCard =
        card.querySelector('a[href*="start_radio=1"]') !== null ||
        /^mix\s*[-–—]/i.test(extractTitle(card));
      if (yt.hideMixes && isMixCard) {
        clearSlopUiForTarget(card);
        trackHide(card, 'YouTube Mix', 'ads');
        counts.ads++;
        continue;
      }

      // Already watched video
      const watchedPct = getWatchedPercent(card);
      if (hideWatchedHere && watchedPct >= yt.watchedThresholdPercent) {
        clearSlopUiForTarget(card);
        trackHide(card, `Already watched (${Math.round(watchedPct)}%)`, 'watched');
        counts.watched++;
        continue;
      }

      const title = extractTitle(card);
      const channel = extractChannel(card);
      const channelLower = channel.toLowerCase();

      // Allowlisted channel bypasses clickbait/keyword filtering
      const isAllowlisted = channelLower.length > 0 && allowChannels.has(channelLower);

      // Blocked channel
      if (!isAllowlisted && channelLower && blockedChannels.has(channelLower)) {
        clearSlopUiForTarget(card);
        trackHide(card, `Blocked channel: ${channel}`, 'domains');
        counts.domains++;
        continue;
      }

      // Blocked keyword in title
      const titleLower = title.toLowerCase();
      const matchedKeyword = !isAllowlisted
        ? blockedKeywords.find((kw) => titleLower.includes(kw))
        : undefined;
      if (matchedKeyword) {
        clearSlopUiForTarget(card);
        trackHide(card, `Blocked keyword: ${matchedKeyword}`, 'aiSlop');
        counts.aiSlop++;
        continue;
      }

      // Clickbait & slop title detection (Optional AI Slop Remover)
      const signature = `yt-${fastTextHash(`${channel}|${title}`)}`;
      if (
        settings.aiSlop.enabled &&
        !isAllowlisted &&
        yt.filterClickbaitTitles &&
        !revealedSignatures.has(signature)
      ) {
        const clickbait = isClickbaitTitle(title);
        const slop = scoreText(title, {
          sensitivity: settings.aiSlop.sensitivity,
          context: 'post',
        });

        if (clickbait.flagged || slop.verdict === 'slop') {
          const reason = clickbait.flagged
            ? clickbait.reason
            : slop.reasons[0] ?? 'AI slop title';
          const score = clickbait.flagged ? clickbait.score : slop.score;

          applySlopAction(card, {
            mode: settings.aiSlop.mode,
            signature,
            reason,
            score,
            category: 'aiSlop',
            allowLabel: channel ? `Allow ${channel}` : undefined,
            onShowAnyway: () => {
              revealedSignatures.add(signature);
              callbacks.onRequestRescan?.();
            },
            onAllow: channel
              ? () => {
                  callbacks.onAllowChannel?.(channel);
                  callbacks.onRequestRescan?.();
                }
              : undefined,
          });
          slopTargets.add(card);
          counts.aiSlop++;
          continue;
        }
      }

      // Clean card: restore if previously hidden/collapsed
      if (hiddenElements.has(card)) {
        restoreElement(card);
        hiddenElements.delete(card);
      }
      if (slopTargets.has(card)) {
        clearSlopUiForTarget(card);
        slopTargets.delete(card);
      }

      // Inject subtle inline "Hide channel" button if channel is known
      if (channel && !card.querySelector('[data-webbroom-ui="hide-channel"]')) {
        const channelHost = card.querySelector('ytd-channel-name, #channel-name');
        if (channelHost) {
          const btn = doc.createElement('button');
          btn.type = 'button';
          btn.className = 'webbroom-yt-hide-channel';
          btn.setAttribute('data-webbroom-ui', 'hide-channel');
          btn.setAttribute('aria-label', `Hide channel ${channel}`);
          btn.textContent = 'Hide channel';
          btn.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            callbacks.onBlockChannel?.(channel);
            callbacks.onRequestRescan?.();
          });
          channelHost.appendChild(btn);
        }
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
    site: 'youtube',
    prepaintCss: YOUTUBE_PREPAINT_CSS,
    styleId: 'webbroom-prepaint-youtube',
    spaEvents: ['yt-navigate-finish'],
    syncGates,
    scan,
    reset,
    handleNavigation,
  };
}

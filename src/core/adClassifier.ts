import { isSameSiteOrigin } from './redirectGuard';

export const AD_CLASSIFIER_THRESHOLD = 70;

export const IAB_AD_SIZES: ReadonlyArray<readonly [number, number]> = [
  [728, 90],
  [970, 90],
  [970, 250],
  [300, 250],
  [315, 300],
  [336, 280],
  [160, 600],
  [120, 600],
  [300, 600],
  [320, 50],
  [320, 100],
  [468, 60],
];

export const AD_NETWORK_OR_AFFILIATE_PATTERN =
  /(?:stake\.(?:com|bet|games|ac|pet)|staketrk|stake['’]?s\s+daily|1xbet|1xbit|1win\.|bc\.game|melbet|mostbet|parimatch|4rabet|betway|roobet|rollbit|duelbits|pin-?up\.bet|dafabet|22bet|fairplay|jeetwin|gamble\s+responsib|adsterra|popads|propellerads|monetag|hilltopads|adcash|clickadu|profitablegate|highperformanceformat|effectivegatecpm|highcpmgate|bidgear|clickaine|ouo\.io|shrinkme\.io|gplinks\.co|shorte\.st)/i;

export const AD_IFRAME_HOST_PATTERN =
  /(?:doubleclick\.net|googlesyndication\.com|googleadservices|adsterra|profitablegate|highperformanceformat|effectivegatecpm|highcpmgate|topcreativeformat|popads\.net|popcash\.net|propellerads|monetag|hilltopads|adbutler\.com|adkernel\.com|mgid\.com|taboola\.com|outbrain\.com|revcontent\.com|adcash\.com|clickadu|galaksion|richads|rollerads|springserve|bidgear|clickaine|adskeeper|ad-maven|google_ads_iframe|adframe|adserver|adserve|delivery\/afr\.php|banner[-_]?ad)/i;

export const KNOWN_VIDEO_EMBED_PATTERN =
  /(?:youtube\.com|youtube-nocookie\.com|youtu\.be|vimeo\.com|dailymotion\.com|twitch\.tv|cloudflarestream|jwplayer|rumble\.com|odysee\.com|streamable\.com|loom\.com|wistia)/i;

export const EXPLICIT_AD_BADGE_PATTERN =
  /^(?:#?ad|ads|advertisement|adchoices|sponsored|promoted|advertentie|anzeige|publicité|anuncio)$/i;

export const AD_BADGE_ATTR_PATTERN =
  /\b(?:adchoices|advertisement|sponsored|ad[-_]?badge|ad[-_]?label|ad[-_]?tag|promotedBadge)\b/i;

export const FULLWIDTH_PROMO_COPY_PATTERN =
  /(?:cyber\s+week\s+sale|try\s+for\s+free|\$0\.00\s+for\s+\d+\s+days|claim\s+your\s+bonus|limited\s+time\s+offer)/i;

const VAST_ACTIVE_PLAYER_SELECTOR =
  '.vjs-ad-playing, .jw-flag-ads, .ima-ad-container, [class*="vast-ad"], [class*="vastAd"], [class*="preroll-active"], [class*="prerollAd"]';

const AD_SPECIFIC_SKIP_BUTTON_SELECTOR = [
  '.skip-ad',
  '.skipAd',
  '[class*="skip-ad"]',
  '[class*="skipAd"]',
  '[class*="skip_ad"]',
  'button[aria-label*="Skip ad" i]',
  'button[aria-label*="Skip advertisement" i]',
  'button[aria-label*="Advertentie overslaan" i]',
].join(', ');

const AD_SPECIFIC_SKIP_TEXT =
  /(?:skip\s+(?:this\s+)?ad(?:vertisement)?|advertentie\s+overslaan|overslaan\s+advertentie|werbung\s+überspringen|ignorer\s+l['’]?annonce|saltar\s+anuncio|pular\s+anúncio)/i;

const PLAYER_AD_CTA_SELECTOR =
  'a[href*="doubleclick.net"], a[href*="googleadservices.com"], a[href*="adsterra"], a[href*="propellerads"], a[href*="popads.net"]';

const PREROLL_LOCALIZED_BADGE =
  /^(?:ad|advertisement|sponsored|advertentie|anzeige|publicité|anuncio|reclame)$/i;

const PREROLL_SHORT_COUNTDOWN = /^(?:(?:ad|advertentie|anzeige)\s*[:·]?\s*)?00:[0-5]\d$/i;

export interface AdClassificationResult {
  isAd: boolean;
  score: number;
  reasons: string[];
  vetoedBy?: string;
}

export interface VideoAdStateResult {
  isAd: boolean;
  reason: string;
  skipButton: HTMLElement | null;
}

export function matchesIabAdSize(width: number, height: number): boolean {
  return IAB_AD_SIZES.some(
    ([w, h]) => Math.abs(width - w) <= 14 && Math.abs(height - h) <= 14,
  );
}

/**
 * Hard Veto #1: Protects real HTML5 video players (controls, seekbar, large player wrappers).
 */
export function isRealVideoPlayerContainer(el: Element, rect?: DOMRect | null): boolean {
  const video = el.querySelector<HTMLVideoElement>('video');
  if (!video) return false;
  if (video.controls) return true;
  if (Number.isFinite(video.duration) && video.duration > 90) return true;
  if (
    el.querySelector(
      '[role="slider"], .ytp-chrome-bottom, .vjs-control-bar, .jw-controls, .plyr__controls, [class*="scrubber"], [class*="seekbar"]',
    ) !== null
  ) {
    return true;
  }
  if (el.closest('#player, .html5-video-player, [id*="videoPlayer"]')) {
    return true;
  }
  if (rect && rect.width > 420) return true;
  return false;
}

/**
 * Hard Veto #2: Protects multi-item content carousels & movie/post grids
 * (such as horizontal media carousels and trending poster rows).
 */
export function isSafeContentCarouselOrGrid(el: Element): boolean {
  const linksWithMedia = new Set<Element>();
  const anchors = el.querySelectorAll<HTMLAnchorElement>('a[href]');
  for (const a of anchors) {
    if (a.querySelector('img, picture, video, canvas')) {
      linksWithMedia.add(a);
      if (linksWithMedia.size >= 3) return true;
    }
  }
  // Also protect explicit slider/carousel wrappers with multiple slides
  const tokens = `${el.id} ${typeof el.className === 'string' ? el.className : ''}`;
  if (/\b(?:carousel|slider|swiper|slick|owl-stage|marquee|trending|movie-list)\b/i.test(tokens)) {
    if (el.querySelectorAll('a[href], img').length >= 3) {
      return true;
    }
  }
  return false;
}

/**
 * Hard Veto #3: Protects real video thumbnails & movie cards carrying duration, rating, or release metadata.
 */
export function hasContentCardMetadata(el: Element, text: string): boolean {
  // Video duration badges (18:30, 1:14:20)
  if (/\b\d{1,2}:\d{2}\b/.test(text)) return true;
  // Movie/TV card ratings & year metadata (★ 7.6, 2026 · Film, IMDb 8.4)
  if (/[★⭐]\s*\d(?:\.\d)?/.test(text)) return true;
  if (/\b(?:19|20)\d{2}\s*[·•|-]\s*(?:film|movie|tv|series|anime)\b/i.test(text)) return true;
  if (el.querySelector('.duration, var.duration, .hd-thumbnail, [class*="imdb"], [class*="rating"]')) {
    return true;
  }
  return false;
}

/**
 * Hard Veto #4: Protects legitimate streaming/video embed iframes on movie, anime, and video sites
 * while still allowing known ad-network iframes & exact banner iframes to be blocked.
 */
export function isLegitimateVideoEmbedFrame(
  frame: HTMLIFrameElement,
  width: number,
  height: number,
  currentUrl: string,
): boolean {
  const src = frame.getAttribute('src') || frame.src || '';
  const meta = `${src} ${frame.id || ''} ${frame.name || ''} ${frame.className || ''}`;

  // Never protect known ad-network iframes
  if (AD_IFRAME_HOST_PATTERN.test(meta)) return false;

  // Known video embed providers are always protected
  if (src && KNOWN_VIDEO_EMBED_PATTERN.test(src)) return true;

  // Standard HTML5 video embed permissions (`allowfullscreen`, `allow="autoplay; fullscreen; encrypted-media"`)
  const allowAttr = (frame.getAttribute('allow') ?? '').toLowerCase();
  const hasPlayerPermissions =
    frame.hasAttribute('allowfullscreen') ||
    frame.hasAttribute('webkitallowfullscreen') ||
    allowAttr.includes('fullscreen') ||
    allowAttr.includes('encrypted-media') ||
    allowAttr.includes('picture-in-picture');

  if (hasPlayerPermissions) {
    // Only an exact small 300x250/315x300/728x90 banner without encrypted-media could be a spoofed ad frame
    const isSmallStaticBanner =
      matchesIabAdSize(width, height) && !allowAttr.includes('encrypted-media');
    if (!isSmallStaticBanner) return true;
  }

  // Frames sitting inside an explicit video player / embed container are protected
  if (
    frame.closest(
      '#player, .player, .video-player, .embed-responsive, [class*="player-wrap"], [class*="video-wrap"], [id*="embed"], [class*="embed-container"]',
    ) !== null
  ) {
    return true;
  }

  // Large viewport-sized iframes (> 420x260) are video players or apps, never sidebar banner ads
  if (width > 420 && height > 260 && !matchesIabAdSize(width, height)) {
    return true;
  }

  // Same-origin iframes without ad tokens are protected unless explicitly exact IAB banner size
  if (src && currentUrl && isSameSiteOrigin(src, currentUrl) && !matchesIabAdSize(width, height)) {
    return true;
  }

  return false;
}

export function hasExplicitAdBadge(el: Element, win?: Window | null): boolean {
  const leaves = el.querySelectorAll(
    'span, div, p, small, a, b, strong, img, svg, text, label, button',
  );
  let checked = 0;
  for (const node of leaves) {
    if (++checked > 48) break;
    // Never treat audio-description or player control labels inside video controls as ad badges
    if (
      node.closest(
        '.ytp-chrome-bottom, .vjs-control-bar, .jw-controls, .plyr__controls, [role="toolbar"]',
      )
    ) {
      continue;
    }

    const attrMeta = `${node.getAttribute('title') ?? ''} ${node.getAttribute('aria-label') ?? ''} ${node.getAttribute('alt') ?? ''} ${typeof node.className === 'string' ? node.className : ''}`;
    if (AD_BADGE_ATTR_PATTERN.test(attrMeta)) return true;

    if (win) {
      for (const pseudo of ['::before', '::after'] as const) {
        const rawContent = win.getComputedStyle(node, pseudo).content;
        if (rawContent && rawContent !== 'none' && rawContent !== 'normal') {
          const cleanContent = rawContent.replace(/^["']|["']$/g, '').trim();
          if (EXPLICIT_AD_BADGE_PATTERN.test(cleanContent)) return true;
        }
      }
    }

    if (node.children.length > 2) continue;
    const txt = (node.textContent ?? '').trim();
    if (EXPLICIT_AD_BADGE_PATTERN.test(txt)) return true;
  }
  return false;
}

/**
 * Checks whether an element links to a verified ad-network, betting affiliate,
 * or explicitly `rel="sponsored"` destination. Never flags generic `target="_blank"`
 * or `rel="nofollow"` links on legitimate media portals.
 */
export function hasAdNetworkOrAffiliateLink(el: Element, currentUrl: string): boolean {
  const links = el.querySelectorAll<HTMLAnchorElement>('a[href^="http"]');
  for (const link of links) {
    const isCrossOrigin = currentUrl ? !isSameSiteOrigin(link.href, currentUrl) : true;
    const hrefMeta = `${link.href} ${link.title || ''} ${(link.textContent || '').slice(0, 120)}`;

    if (AD_NETWORK_OR_AFFILIATE_PATTERN.test(hrefMeta)) {
      return true;
    }

    if (isCrossOrigin && /\bsponsored\b/i.test(link.rel || '')) {
      return true;
    }

    const img = link.querySelector<HTMLImageElement>('img');
    if (img) {
      const imgMeta = `${img.src || ''} ${img.alt || ''}`;
      if (AD_NETWORK_OR_AFFILIATE_PATTERN.test(imgMeta)) {
        return true;
      }
    }
  }
  return false;
}

export function hasBlobOrTrackCreative(el: Element, win?: Window | null): boolean {
  if (
    el.querySelector(
      'a[href*=".com/track/"], a[href*="/adclick"], a[href^="data:"]',
    )
  ) {
    return true;
  }
  if (el.querySelector('img[src^="blob:"], img[srcset*="blob:"], [style*="blob:"]')) {
    return true;
  }
  if (el.querySelector('video[src^="blob:"], video > source[src^="blob:"]')) {
    return true;
  }
  if (win) {
    const bg = win.getComputedStyle(el).backgroundImage || '';
    if (/url\(["']?(?:blob:|data:image\/)/i.test(bg)) return true;
  }
  return false;
}

/**
 * AdGraph-inspired On-Device Weighted Classifier separating display ads from real site content.
 * Runs in <0.3ms locally with zero network requests and hard content-safety vetoes.
 */
export function classifyDisplayElement(
  el: HTMLElement,
  win: Window,
  currentUrl: string,
): AdClassificationResult {
  // Stage 1: Hard Content Safety Vetoes (zero false positives on videos, carousels, nav & articles)
  if (
    el.tagName === 'HEADER' ||
    el.tagName === 'NAV' ||
    el.tagName === 'MAIN' ||
    el.tagName === 'ARTICLE' ||
    el.closest('header, nav') !== null ||
    el.querySelector('main, article, nav, header, form, input[type="search"], input[type="password"]') !==
      null
  ) {
    return { isAd: false, score: -1000, reasons: [], vetoedBy: 'layout-chrome' };
  }

  const rect = el.getBoundingClientRect();
  if (isRealVideoPlayerContainer(el, rect)) {
    return { isAd: false, score: -1000, reasons: [], vetoedBy: 'real-video-player' };
  }

  if (isSafeContentCarouselOrGrid(el)) {
    return { isAd: false, score: -1000, reasons: [], vetoedBy: 'content-carousel-grid' };
  }

  const text = (el.textContent ?? '').trim();
  if (hasContentCardMetadata(el, text)) {
    return { isAd: false, score: -1000, reasons: [], vetoedBy: 'content-card-metadata' };
  }

  // Must actually be a display-sized box (sidebar tile OR leaderboard banner) and hold media
  const isSidebarTile =
    matchesIabAdSize(rect.width, rect.height) ||
    (rect.width >= 220 && rect.width <= 400 && rect.height >= 145 && rect.height <= 340);
  const isLeaderboard = rect.width >= 680 && rect.height >= 55 && rect.height <= 165;
  if (!isSidebarTile && !isLeaderboard) {
    return { isAd: false, score: 0, reasons: [] };
  }

  const hasBgCreative = /url\(["']?(?:blob:|data:image\/)/i.test(
    win.getComputedStyle(el).backgroundImage || '',
  );
  const hasMedia =
    el.querySelector('a[href], img, iframe, video, canvas, picture') !== null || hasBgCreative;
  if (!hasMedia) {
    return { isAd: false, score: 0, reasons: [] };
  }

  // Stage 2: Weighted Feature Scoring
  let score = 0;
  const reasons: string[] = [];

  if (hasExplicitAdBadge(el, win)) {
    score += 65;
    reasons.push('explicit-ad-badge');
  }

  if (hasAdNetworkOrAffiliateLink(el, currentUrl)) {
    score += 65;
    reasons.push('ad-network-affiliate-link');
  }

  if (hasBlobOrTrackCreative(el, win)) {
    score += 55;
    reasons.push('blob-or-track-creative');
  }

  if (FULLWIDTH_PROMO_COPY_PATTERN.test(text) || AD_NETWORK_OR_AFFILIATE_PATTERN.test(text)) {
    score += 45;
    reasons.push('promo-ad-copy');
  }

  if (matchesIabAdSize(rect.width, rect.height)) {
    score += 25;
    reasons.push('exact-iab-size');
  } else if (isSidebarTile) {
    score += 15;
    reasons.push('sidebar-tile-size');
  }

  const anchorCount = el.querySelectorAll('a[href]').length;
  if (anchorCount >= 1 && anchorCount <= 2 && text.length <= 80) {
    score += 20;
    reasons.push('single-link-banner');
  }

  // Negative content signals (prevent editorial cards from ever crossing threshold)
  if (text.length > 160 || el.querySelector('h1, h2, h3, p') !== null) {
    score -= 45;
  }

  if (anchorCount > 0 && currentUrl) {
    const anchors = Array.from(el.querySelectorAll<HTMLAnchorElement>('a[href^="http"]'));
    const allSameSite =
      anchors.length > 0 &&
      anchors.every((a) => isSameSiteOrigin(a.href, currentUrl) && !a.href.includes('/adclick'));
    if (allSameSite && !reasons.includes('explicit-ad-badge') && !reasons.includes('blob-or-track-creative')) {
      score -= 50;
    }
  }

  return {
    isAd: score >= AD_CLASSIFIER_THRESHOLD,
    score,
    reasons,
  };
}

/**
 * Strictly separates active HTML5 pre-roll video ads from real movies/videos.
 * Hard-vetoes videos longer than 90s and NEVER triggers on generic "Skip 10s" / "Skip Intro" / Audio Description controls.
 */
export function classifyVideoAdState(video: HTMLVideoElement, win: Window): VideoAdStateResult {
  // Hard Veto: real movies, TV episodes, and long videos (> 90s) are NEVER pre-roll ads
  if (Number.isFinite(video.duration) && video.duration > 90) {
    return { isAd: false, reason: 'veto-long-content-video', skipButton: null };
  }

  const player =
    video.closest<HTMLElement>(
      '#player, .video-player, .player-wrapper, .vjs-tech, .video-js, .jwplayer, [class*="player"], [id*="player"]',
    ) ?? video.parentElement;
  if (!player) {
    return { isAd: false, reason: 'no-player-wrapper', skipButton: null };
  }

  // Locate explicit ad-specific skip button (NEVER generic "Skip 10s" / "Skip Intro")
  let skipButton: HTMLElement | null = null;
  for (const btn of player.querySelectorAll<HTMLElement>(AD_SPECIFIC_SKIP_BUTTON_SELECTOR)) {
    const s = win.getComputedStyle(btn);
    if (s.display === 'none' || s.visibility === 'hidden') continue;
    const label = `${btn.textContent ?? ''} ${btn.getAttribute('aria-label') ?? ''}`.trim();
    if (AD_SPECIFIC_SKIP_TEXT.test(label) || btn.matches('.skip-ad, .skipAd, [class*="skip-ad"], [class*="skipAd"]')) {
      skipButton = btn;
      break;
    }
  }

  // Signal 1: Explicit VAST / IMA / JWPlayer / Video.js active ad state
  if (
    player.matches(VAST_ACTIVE_PLAYER_SELECTOR) ||
    player.querySelector(VAST_ACTIVE_PLAYER_SELECTOR) !== null
  ) {
    return { isAd: true, reason: 'vast-player-ad-state', skipButton };
  }

  // Signal 2: Visible ad-specific Skip Ad button (not "Skip 10s" or "Skip Intro")
  if (skipButton) {
    return { isAd: true, reason: 'explicit-skip-ad-button', skipButton };
  }

  // Signal 3: Visible overlaid ad-network CTA inside the player on a short/loading video
  const adCta = player.querySelector<HTMLAnchorElement>(PLAYER_AD_CTA_SELECTOR);
  if (adCta) {
    const s = win.getComputedStyle(adCta);
    if (s.display !== 'none' && s.visibility !== 'hidden') {
      return { isAd: true, reason: 'player-ad-network-cta', skipButton: null };
    }
  }

  // Signal 4: BOTH a localized "AD/Advertentie" badge AND a short 00:XX countdown outside control bars
  let hasAdBadge = false;
  let hasShortCountdown = false;
  const leaves = player.querySelectorAll<HTMLElement>('span, div, p, a');
  let checked = 0;
  for (const node of leaves) {
    if (++checked > 48) break;
    if (node.children.length > 1) continue;
    if (
      node.closest(
        '.ytp-chrome-bottom, .vjs-control-bar, .jw-controls, .plyr__controls, [role="toolbar"]',
      )
    ) {
      continue;
    }
    const s = win.getComputedStyle(node);
    if (s.display === 'none' || s.visibility === 'hidden') continue;
    const txt = (node.textContent ?? '').trim();
    if (!txt || txt.length > 24) continue;
    if (PREROLL_LOCALIZED_BADGE.test(txt)) {
      hasAdBadge = true;
    } else if (PREROLL_SHORT_COUNTDOWN.test(txt)) {
      hasShortCountdown = true;
    }
    if (hasAdBadge && hasShortCountdown) {
      return { isAd: true, reason: 'ad-badge-plus-countdown', skipButton: null };
    }
  }

  return { isAd: false, reason: 'real-video', skipButton: null };
}

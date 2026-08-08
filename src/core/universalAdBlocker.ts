import {
  AD_IFRAME_HOST_PATTERN,
  AD_NETWORK_OR_AFFILIATE_PATTERN,
  classifyDisplayElement,
  classifyVideoAdState,
  hasAdNetworkOrAffiliateLink,
  hasBlobOrTrackCreative,
  hasExplicitAdBadge,
  isLegitimateVideoEmbedFrame,
  isRealVideoPlayerContainer,
  matchesIabAdSize,
} from './adClassifier';
import { applyRootGates, hideElementCleanly, restoreElement } from './domEngine';
import { isSameSiteOrigin } from './redirectGuard';
import { isFilteringPaused, isHostAllowlisted } from './storage';
import type { WebBroomSettings } from './types';

export const UNIVERSAL_COSMETIC_STYLE_ID = 'webbroom-universal-cosmetic';

/**
 * Zero-FOUS universal cosmetic CSS rules active on every site when AdBlocker is enabled.
 * Common anti-adblock bait classes require `:has(...)` child media so empty bait elements
 * keep `display: block` and `offsetHeight > 0` (preventing anti-adblock detection!).
 */
export const UNIVERSAL_COSMETIC_CSS = `
html[data-webbroom-cosmetic="1"] ins.adsbygoogle:has(iframe, img, a, div, ins),
html[data-webbroom-cosmetic="1"] [id^="div-gpt-ad"]:has(iframe, img, a, div),
html[data-webbroom-cosmetic="1"] [id^="google_ads_iframe"],
html[data-webbroom-cosmetic="1"] [data-ad-slot]:has(iframe, img, a, div),
html[data-webbroom-cosmetic="1"] [data-ad-client]:has(iframe, img, a, div),
html[data-webbroom-cosmetic="1"] [data-ad-unit]:has(iframe, img, a, div),
html[data-webbroom-cosmetic="1"] [id*="taboola-"],
html[data-webbroom-cosmetic="1"] .OUTBRAIN,
html[data-webbroom-cosmetic="1"] [data-widget-id*="outbrain"],
html[data-webbroom-cosmetic="1"] [id*="mgid-"],
html[data-webbroom-cosmetic="1"] .ad-banner:has(iframe, img, a, video, canvas, div),
html[data-webbroom-cosmetic="1"] .ad-container:has(iframe, img, a, video, canvas, div),
html[data-webbroom-cosmetic="1"] .adContainer:has(iframe, img, a, video, canvas, div),
html[data-webbroom-cosmetic="1"] .ad-box:has(iframe, img, a, video, canvas, div),
html[data-webbroom-cosmetic="1"] .adBox:has(iframe, img, a, video, canvas, div),
html[data-webbroom-cosmetic="1"] .adsBox:has(iframe, img, a, video, canvas, div),
html[data-webbroom-cosmetic="1"] .ad-slot:has(iframe, img, a, video, canvas, div),
html[data-webbroom-cosmetic="1"] .adSlot:has(iframe, img, a, video, canvas, div),
html[data-webbroom-cosmetic="1"] .ad-unit:has(iframe, img, a, video, canvas, div),
html[data-webbroom-cosmetic="1"] .adUnit:has(iframe, img, a, video, canvas, div),
html[data-webbroom-cosmetic="1"] .ad-zone:has(iframe, img, a, video, canvas, div),
html[data-webbroom-cosmetic="1"] .adZone:has(iframe, img, a, video, canvas, div),
html[data-webbroom-cosmetic="1"] .ad-link,
html[data-webbroom-cosmetic="1"] [data-ad-zone],
html[data-webbroom-cosmetic="1"] [data-zone-id],
html[data-webbroom-cosmetic="1"] [data-size="300x250"]:has(iframe, img, a, video, canvas, div),
html[data-webbroom-cosmetic="1"] [data-size="728x90"]:has(iframe, img, a, video, canvas, div),
html[data-webbroom-cosmetic="1"] [data-size="970x90"]:has(iframe, img, a, video, canvas, div),
html[data-webbroom-cosmetic="1"] [data-size="300x600"]:has(iframe, img, a, video, canvas, div),
html[data-webbroom-cosmetic="1"] [data-size="160x600"]:has(iframe, img, a, video, canvas, div),
html[data-webbroom-cosmetic="1"] [id*="300x250"]:has(iframe, img, a, video, canvas, div),
html[data-webbroom-cosmetic="1"] [id*="728x90"]:has(iframe, img, a, video, canvas, div),
html[data-webbroom-cosmetic="1"] .underplayerAd,
html[data-webbroom-cosmetic="1"] [class*="underPlayer"]:has(iframe, img, a, video),
html[data-webbroom-cosmetic="1"] [id*="underPlayer"]:has(iframe, img, a, video),
html[data-webbroom-cosmetic="1"] .sidebarAds,
html[data-webbroom-cosmetic="1"] .sideAds,
html[data-webbroom-cosmetic="1"] .watchpageAd,
html[data-webbroom-cosmetic="1"] .middleAdContainer,
html[data-webbroom-cosmetic="1"] .emptyBlockSpace,
html[data-webbroom-cosmetic="1"] .js_promoItem,
html[data-webbroom-cosmetic="1"] .adsRemoveButtonWrapper,
html[data-webbroom-cosmetic="1"] .js-adsRemoveButton,
html[data-webbroom-cosmetic="1"] .ad-tabSplit,
html[data-webbroom-cosmetic="1"] .ads-error-notice,
html[data-webbroom-cosmetic="1"] .ab_message,
html[data-webbroom-cosmetic="1"] .adblockMessage,
html[data-webbroom-cosmetic="1"] #adblockMessage,
html[data-webbroom-cosmetic="1"] [class*="adblockMessage"],
html[data-webbroom-cosmetic="1"] [class*="adBlockWarning"],
html[data-webbroom-cosmetic="1"] .promotedVideoBlock,
html[data-webbroom-cosmetic="1"] .category-sidebar-ad,
html[data-webbroom-cosmetic="1"] div[id*="bannerContainer"]:has(iframe, img, a, video),
html[data-webbroom-cosmetic="1"] .promote-video-box,
html[data-webbroom-cosmetic="1"] .container_recommended_ads,
html[data-webbroom-cosmetic="1"] .top-banner:has(a, img, iframe, button),
html[data-webbroom-cosmetic="1"] .player-banner-container,
html[data-webbroom-cosmetic="1"] .ads-banner-container,
html[data-webbroom-cosmetic="1"] [data-role="banner"]:has(a, img, iframe),
html[data-webbroom-cosmetic="1"] [class*="topBanner"]:has(a, img, iframe),
html[data-webbroom-cosmetic="1"] [class*="promoBanner"]:has(a, img, iframe),
html[data-webbroom-cosmetic="1"] [data-webbroom-shadow-ad="1"],
html[data-webbroom-cosmetic="1"] a[href*=".com/track/"],
html[data-webbroom-cosmetic="1"] .video-ad-overlay,
html[data-webbroom-cosmetic="1"] [class*="adOverlay"],
html[data-webbroom-cosmetic="1"] .sticky-ad:has(iframe, img, a, video, div),
html[data-webbroom-cosmetic="1"] .floating-ad:has(iframe, img, a, video, div),
html[data-webbroom-cosmetic="1"] .bottom-ad-banner:has(iframe, img, a, video, div),
html[data-webbroom-cosmetic="1"] .popunder-overlay,
html[data-webbroom-cosmetic="1"] iframe[width="300"][height="250"],
html[data-webbroom-cosmetic="1"] iframe[width="315"][height="300"],
html[data-webbroom-cosmetic="1"] iframe[width="728"][height="90"],
html[data-webbroom-cosmetic="1"] iframe[width="970"][height="90"],
html[data-webbroom-cosmetic="1"] iframe[width="160"][height="600"],
html[data-webbroom-cosmetic="1"] iframe[width="300"][height="600"],
html[data-webbroom-cosmetic="1"] iframe[src*="doubleclick.net"],
html[data-webbroom-cosmetic="1"] iframe[src*="googlesyndication.com"],
html[data-webbroom-cosmetic="1"] iframe[src*="adsterra"],
html[data-webbroom-cosmetic="1"] iframe[src*="popads.net"],
html[data-webbroom-cosmetic="1"] iframe[src*="popcash.net"],
html[data-webbroom-cosmetic="1"] iframe[src*="propellerads"],
html[data-webbroom-cosmetic="1"] iframe[src*="monetag"],
html[data-webbroom-cosmetic="1"] iframe[src*="hilltopads"],
html[data-webbroom-cosmetic="1"] iframe[src*="adbutler"],
html[data-webbroom-cosmetic="1"] iframe[src*="delivery/afr.php"],
html[data-webbroom-cosmetic="1"] iframe[src*="mgid.com"],
html[data-webbroom-cosmetic="1"] iframe[src*="taboola.com"],
html[data-webbroom-cosmetic="1"] iframe[src*="outbrain.com"],
html[data-webbroom-cosmetic="1"] iframe[src*="revcontent.com"],
html[data-webbroom-cosmetic="1"] iframe[src*="adcash.com"],
html[data-webbroom-cosmetic="1"] iframe[src*="clickadu"],
html[data-webbroom-cosmetic="1"] iframe[src*="profitablegate"],
html[data-webbroom-cosmetic="1"] iframe[src*="highperformanceformat"],
html[data-webbroom-cosmetic="1"] iframe[src*="effectivegatecpm"],
html[data-webbroom-cosmetic="1"] iframe[src*="highcpmgate"],
html[data-webbroom-cosmetic="1"] iframe[src*="bidgear"] {
  display: none !important;
}
`;

const COSMETIC_AD_SELECTORS = [
  'ins.adsbygoogle',
  '[id^="div-gpt-ad"]',
  '[id^="google_ads_iframe"]',
  '[data-ad-slot]',
  '[data-ad-client]',
  '[data-ad-unit]',
  '[id*="taboola-"]',
  '.OUTBRAIN',
  '[data-widget-id*="outbrain"]',
  '[id*="mgid-"]',
  '.ad-banner',
  '.ad-container',
  '.adContainer',
  '.ad-wrapper',
  '.ads-container',
  '.ad-box',
  '.adBox',
  '.ad_box',
  '.adsBox',
  '.ad-slot',
  '.adSlot',
  '.ad_slot',
  '.ad-unit',
  '.adUnit',
  '.ad-space',
  '.adSpace',
  '.ad-holder',
  '.adHolder',
  '.ad-zone',
  '.adZone',
  '.ad-link',
  '[data-ad-zone]',
  '[data-zone-id]',
  '[data-size="300x250"]',
  '[data-size="728x90"]',
  '[data-size="970x90"]',
  '[data-size="300x600"]',
  '[data-size="160x600"]',
  '[id*="300x250"]',
  '[id*="728x90"]',
  '.underplayerAd',
  '[class*="underPlayer"]',
  '[id*="underPlayer"]',
  '.sidebarAds',
  '.sideAds',
  '.watchpageAd',
  '.middleAdContainer',
  '.emptyBlockSpace',
  '.js_promoItem',
  '.adsRemoveButtonWrapper',
  '.js-adsRemoveButton',
  '.ad-tabSplit',
  '.ads-error-notice',
  '.promotedVideoBlock',
  '.promote-video-box',
  '.container_recommended_ads',
  '.player-banner-container',
  '.ads-banner-container',
  '.category-sidebar-ad',
  'div[id*="bannerContainer"]',
  '.video-ad-overlay',
  '[class*="adOverlay"]',
  '.sticky-ad',
  '.floating-ad',
  '.bottom-ad-banner',
  '.popunder-overlay',
  '[data-webbroom-ad]',
  '[data-webbroom-shadow-ad="1"]',
].join(', ');

const FLOATING_AD_TOKEN_PATTERN =
  /(?:^|[\s_-])(?:ad[-_]?banner|sticky[-_]?ad|floating[-_]?ad|pop[-_]?banner|promo[-_]?float|bet[-_]?banner|casino[-_]?banner|ads[-_]?float|ad[-_]?popup|ad[-_]?modal|footer[-_]?ad|bottom[-_]?ad|top[-_]?ad)(?:$|[\s_-])/i;

const PLAYER_PROMO_OVERLAY_TEXT =
  /(?:watch\s+the\s+full\s+video|unlock\s+full\s+video|upgrade\s+to\s+premium\s+to\s+watch)/i;

const ANTI_ADBLOCK_TEXT_PATTERNS = [
  /disable\s+(?:your\s+)?ad\s*-?\s*block/i,
  /(?:try\s+)?disabling\s+(?:your\s+)?ad\s*-?\s*block/i,
  /contact\s+ad\s*-?\s*block\s+support/i,
  /having\s+issues?\s+with\s+video\s+playback.*ad\s*-?\s*block/i,
  /to\s+play\s+video\s+without\s+any\s+disruption.*ad\s*-?\s*block/i,
  /ad\s*-?\s*block(?:er)?\s+detected/i,
  /turn\s+off\s+(?:your\s+)?ad\s*-?\s*block/i,
  /pause\s+(?:your\s+)?ad\s*-?\s*block/i,
  /please\s+whitelist\s+(?:our|this)\s+(?:site|website|domain)/i,
  /(?:we\s+noticed|it\s+looks\s+like)\s+you(?:'re|\s+are)\s+using\s+an?\s+ad\s*-?\s*block/i,
  /support\s+us\s+by\s+(?:disabling|pausing|turning\s+off)\s+(?:your\s+)?ad\s*-?\s*block/i,
  /allow\s+ads\s+(?:on\s+this\s+site|to\s+continue)/i,
  /ad\s*-?\s*blockers?\s+are\s+not\s+allowed/i,
  /continue\s+without\s+supporting/i,
  /please\s+disable\s+adblock/i,
];

const ANTI_ADBLOCK_IMG_PATTERN =
  /(?:disable[\s_-]?ad[\s_-]?block|ad[\s_-]?block(?:er)?[\s_-]?(?:detect|warn|notice|modal|shield|banner|alert|image|img|popup|wall)|anti[\s_-]?adblock)/i;

const KNOWN_ANTI_ADBLOCK_WALL_SELECTORS = [
  '.fc-ab-root',
  '.fc-dialog-overlay',
  '.fc-dialog-container',
  '[class*="admiral-modal"]',
  '[id*="admiral"]',
  '[id*="adblock-modal"]',
  '[id*="adblocker-popup"]',
  '[id*="ad-blocker-notification"]',
  '#adblockWarning',
  '#adblockTopBar',
  '#adblockMessage',
  '.ab_message',
  '.adblockMessage',
  '[class*="adblockMessage"]',
  '[class*="adBlockWarning"]',
  '#superadblocker',
  '[class*="adblock-overlay"]',
  '[class*="adblock-modal"]',
].join(', ');

const BACKDROP_TOKEN_PATTERN = /(?:^|[\s_-])(?:overlay|backdrop|dimmer|mask|modal-bg)(?:$|[\s_-])/i;

/**
 * Protects empty/offscreen anti-adblock bait elements (like `<div class="ad-banner">&nbsp;</div>`
 * or `<ins class="adsbygoogle"></ins>`) from being hidden so site bait checks pass stealthily.
 */
function isEmptyOrOffscreenBait(el: HTMLElement, win: Window | null): boolean {
  const hasRealMedia = el.querySelector('img, iframe, video, canvas, a[href], svg') !== null;
  if (hasRealMedia) return false;

  const tokens = `${el.id} ${typeof el.className === 'string' ? el.className : ''}`;
  if (/\b(?:adsbox|ad-bait|pub_300x250|text-ad-links)\b/i.test(tokens)) {
    return true;
  }

  const textLen = (el.textContent ?? '').trim().length;
  // Empty container with no media children & almost no text (e.g. "&nbsp;") -> classic DOM bait!
  if (el.children.length === 0 && textLen <= 4) {
    const styleHeight = parseInt(el.style.height || '0', 10) || 0;
    const rect = win ? el.getBoundingClientRect() : null;
    const h = Math.max(styleHeight, rect?.height ?? 0);
    if (h < 40) return true;
  }

  if (win) {
    const rect = el.getBoundingClientRect();
    if (rect.left < -1000 || rect.top < -1000) return true;
    if (rect.width > 0 && rect.width <= 2 && rect.height > 0 && rect.height <= 2) return true;
  }

  return false;
}

function isAntiAdblockModalText(text: string): boolean {
  if (!text || text.length < 12 || text.length > 1600) return false;
  return ANTI_ADBLOCK_TEXT_PATTERNS.some((re) => re.test(text));
}

function hasAntiAdblockImage(el: Element): boolean {
  const imgs = el.querySelectorAll<HTMLImageElement>('img');
  for (const img of imgs) {
    const meta = `${img.src || ''} ${img.alt || ''} ${img.title || ''} ${img.className || ''}`;
    if (ANTI_ADBLOCK_IMG_PATTERN.test(meta)) return true;
  }
  return false;
}

function isIabAdSubframeViewport(width: number, height: number): boolean {
  if (width <= 0 || height <= 0) return false;
  const isSidebarRect = width >= 220 && width <= 380 && height >= 160 && height <= 340;
  const isLeaderboard = width >= 700 && width <= 990 && height >= 60 && height <= 140;
  const isSkyscraper = width >= 110 && width <= 200 && height >= 500 && height <= 660;
  return isSidebarRect || isLeaderboard || isSkyscraper || matchesIabAdSize(width, height);
}

function findSinglePurposeWrapper(el: HTMLElement): HTMLElement {
  if (el.tagName === 'LI') return el;
  const parent = el.parentElement;
  if (
    parent &&
    parent.tagName !== 'BODY' &&
    parent.tagName !== 'MAIN' &&
    parent.tagName !== 'HTML' &&
    parent.tagName !== 'UL' &&
    parent.tagName !== 'OL' &&
    parent.children.length === 1 &&
    !parent.querySelector('video, article, nav, header, main') &&
    (parent.textContent ?? '').trim().length <= 40
  ) {
    return parent;
  }
  return el;
}

function silenceNestedVideos(el: Element): void {
  const videos = el.querySelectorAll<HTMLVideoElement>('video');
  for (const v of videos) {
    try {
      v.muted = true;
      v.pause?.();
    } catch {
      // Ignore media pause restriction
    }
  }
}

export interface UniversalAdBlockerController {
  syncGates: (doc: Document, settings: WebBroomSettings) => void;
  scan: (doc: Document, settings: WebBroomSettings) => number;
  reset: (doc: Document) => void;
}

export function createUniversalAdBlocker(): UniversalAdBlockerController {
  const hiddenCosmetic = new Set<HTMLElement>();
  const hiddenAntiAdblock = new Set<HTMLElement>();
  const unblurredElements = new Set<HTMLElement>();
  const preAdMutedState = new WeakMap<HTMLVideoElement, boolean>();
  const boundPrerollVideos = new WeakSet<HTMLVideoElement>();
  const activePrerollVideos = new Set<HTMLVideoElement>();
  let blankedSubframeRoot = false;
  let unlockedBodyScroll = false;

  const isOwnedHidden = (el: HTMLElement): boolean =>
    hiddenCosmetic.has(el) || hiddenAntiAdblock.has(el);

  const trackHide = (
    el: HTMLElement,
    reason: string,
    bucket: 'cosmetic' | 'antiAdblock' = 'cosmetic',
  ) => {
    hideElementCleanly(el, reason, 'ads');
    silenceNestedVideos(el);
    if (bucket === 'antiAdblock') {
      hiddenAntiAdblock.add(el);
    } else {
      hiddenCosmetic.add(el);
    }
  };

  const restoreBucket = (bucket: Set<HTMLElement>) => {
    for (const el of bucket) {
      restoreElement(el);
    }
    bucket.clear();
  };

  const restoreVideoAfterAd = (video: HTMLVideoElement) => {
    const originalMuted = preAdMutedState.get(video);
    if (originalMuted !== undefined) {
      try {
        video.muted = originalMuted;
      } catch {
        // Ignore mute restore failure
      }
      preAdMutedState.delete(video);
    }
    try {
      if (video.playbackRate !== 1) video.playbackRate = 1;
    } catch {
      // Ignore playbackRate restore failure
    }
    activePrerollVideos.delete(video);
  };

  const reset = (doc: Document) => {
    restoreBucket(hiddenCosmetic);
    restoreBucket(hiddenAntiAdblock);

    // Also restore any closed-Shadow-DOM ad hosts marked by MAIN-world attachShadow inspector
    for (const host of doc.querySelectorAll<HTMLElement>('[data-webbroom-shadow-ad="1"]')) {
      host.style.removeProperty('display');
    }

    if (blankedSubframeRoot) {
      doc.documentElement?.style.removeProperty('display');
      blankedSubframeRoot = false;
    }

    for (const vid of activePrerollVideos) {
      restoreVideoAfterAd(vid);
    }

    for (const el of unblurredElements) {
      el.style.removeProperty('filter');
      el.style.removeProperty('pointer-events');
      el.style.removeProperty('user-select');
    }
    unblurredElements.clear();

    if (unlockedBodyScroll) {
      doc.documentElement?.style.removeProperty('overflow');
      doc.body?.style.removeProperty('overflow');
      unlockedBodyScroll = false;
    }
  };

  const isActiveOnDocument = (doc: Document, settings: WebBroomSettings): boolean => {
    if (isFilteringPaused(settings) || !settings.adBlock.enabled) return false;
    const href = doc.defaultView?.location?.href ?? '';
    if (href && isHostAllowlisted(href, settings.adBlock.allowlistedSites)) {
      return false;
    }
    return true;
  };

  const syncGates = (doc: Document, settings: WebBroomSettings) => {
    const active = isActiveOnDocument(doc, settings);
    applyRootGates(doc, {
      'data-webbroom-cosmetic': active && settings.adBlock.cosmeticFiltering,
    });
    doc.documentElement?.setAttribute(
      'data-webbroom-antiadblock',
      active && settings.adBlock.antiAdblockBypass ? '1' : '0',
    );
  };

  const scan = (doc: Document, settings: WebBroomSettings): number => {
    syncGates(doc, settings);

    // Prune detached SPA nodes so sets never leak memory during long sessions
    for (const el of hiddenCosmetic) {
      if (!el.isConnected) hiddenCosmetic.delete(el);
    }
    for (const el of hiddenAntiAdblock) {
      if (!el.isConnected) hiddenAntiAdblock.delete(el);
    }
    for (const el of unblurredElements) {
      if (!el.isConnected) unblurredElements.delete(el);
    }
    for (const vid of activePrerollVideos) {
      if (!vid.isConnected) activePrerollVideos.delete(vid);
    }

    if (!isActiveOnDocument(doc, settings)) {
      reset(doc);
      return 0;
    }

    const win = doc.defaultView;
    const currentUrl = win?.location?.href ?? '';
    const handledInPass = new Set<HTMLElement>();
    let blockedAds = 0;

    if (settings.adBlock.cosmeticFiltering) {
      // 0. Subframe Self-Blanking: if we are running inside an IAB-sized ad subframe (`window !== window.top`),
      // collapse the entire subframe from inside so cross-origin/blob ad iframes render nothing!
      if (win && doc.body && doc.documentElement) {
        let isSubframe = false;
        try {
          isSubframe = win !== win.top;
        } catch {
          isSubframe = true;
        }
        if (isSubframe && isIabAdSubframeViewport(win.innerWidth, win.innerHeight)) {
          const bodyText = (doc.body.textContent ?? '').trim();
          const looksLikeRealVideoCard = /\b\d{1,2}:\d{2}\b/.test(bodyText);
          const hasRealControls = doc.body.querySelector('video[controls], [role="slider"]') !== null;
          if (!looksLikeRealVideoCard && !hasRealControls) {
            const hasSubframeAdSignal =
              hasExplicitAdBadge(doc.body, win) ||
              hasBlobOrTrackCreative(doc.body, win) ||
              AD_NETWORK_OR_AFFILIATE_PATTERN.test(`${currentUrl} ${bodyText}`) ||
              /\bsee\s+more\b/i.test(bodyText);
            if (hasSubframeAdSignal) {
              doc.documentElement.style.setProperty('display', 'none', 'important');
              silenceNestedVideos(doc.body);
              blankedSubframeRoot = true;
              return 1;
            }
          }
        }
      }

      // Re-assert display:none on previously hidden cosmetic ads so site JS can never re-reveal them
      // AND geometry-detected ads never ping-pong back to visible when their hidden rect is 0x0!
      for (const prev of hiddenCosmetic) {
        if (prev.style.display !== 'none') {
          prev.style.setProperty('display', 'none', 'important');
          silenceNestedVideos(prev);
        }
        handledInPass.add(prev);
        blockedAds++;
      }

      // 1. Known ad slots & native ad widgets (skipping empty/offscreen anti-adblock bait elements!)
      const adNodes = doc.querySelectorAll<HTMLElement>(COSMETIC_AD_SELECTORS);
      for (const el of adNodes) {
        if (el.hasAttribute('data-webbroom-ui') || el.closest('[data-webbroom-ui]')) continue;
        if (el.dataset.webbroomHidden !== undefined && !isOwnedHidden(el)) continue;
        if (handledInPass.has(el)) continue;
        if (isEmptyOrOffscreenBait(el, win)) continue;
        trackHide(el, 'Cosmetic ad slot');
        handledInPass.add(el);
        blockedAds++;
      }

      // 2. Third-party & First-party/CNAME-proxied IAB ad iframes + invisible click-trap iframes
      // Strictly protects legitimate streaming/video embeds via `isLegitimateVideoEmbedFrame()`.
      const iframes = doc.querySelectorAll<HTMLIFrameElement>('iframe');
      for (const frame of iframes) {
        if (frame.hasAttribute('data-webbroom-ui') || handledInPass.has(frame)) continue;
        const meta = `${frame.src || ''} ${frame.id || ''} ${frame.name || ''} ${frame.className || ''}`;
        let isAdFrame = AD_IFRAME_HOST_PATTERN.test(meta);

        if (!isAdFrame && win) {
          const style = win.getComputedStyle(frame);
          const zIndex = parseInt(style.zIndex, 10) || 0;
          const opacity = parseFloat(style.opacity);
          if (
            (style.position === 'fixed' || style.position === 'absolute') &&
            zIndex >= 900 &&
            opacity <= 0.08
          ) {
            isAdFrame = true;
          }

          if (!isAdFrame) {
            const rect = frame.getBoundingClientRect();
            const w = rect.width || parseInt(frame.getAttribute('width') ?? '0', 10);
            const h = rect.height || parseInt(frame.getAttribute('height') ?? '0', 10);
            if (!isLegitimateVideoEmbedFrame(frame, w, h, currentUrl)) {
              const isSidebarAdFrame = w >= 260 && w <= 360 && h >= 170 && h <= 340;
              if (matchesIabAdSize(w, h) || isSidebarAdFrame) {
                isAdFrame = true;
              }
            }
          }
        }

        if (isAdFrame) {
          const wrapper = findSinglePurposeWrapper(frame);
          trackHide(wrapper, 'Ad iframe');
          handledInPass.add(wrapper);
          if (wrapper !== frame) {
            trackHide(frame, 'Ad iframe');
            handledInPass.add(frame);
          }
          blockedAds++;
        }
      }

      // 3. Class-agnostic Fixed / Sticky Edge & Floating Banner Detector (catches Stake, 1xBet, obfuscated banners)
      if (win && doc.body) {
        const vw = win.innerWidth || 1280;
        const vh = win.innerHeight || 720;
        const candidates = doc.querySelectorAll<HTMLElement>('div, aside, section, footer, a, ins');

        for (const el of candidates) {
          if (
            el.hasAttribute('data-webbroom-ui') ||
            el.closest('[data-webbroom-ui]') ||
            handledInPass.has(el)
          ) {
            continue;
          }
          if (el.dataset.webbroomHidden !== undefined && !isOwnedHidden(el)) continue;
          if (isEmptyOrOffscreenBait(el, win)) continue;
          if (el.tagName === 'HEADER' || el.tagName === 'NAV' || el.closest('header, nav')) {
            continue;
          }
          if (el.querySelector('main, form, input[type="search"], input[type="password"]')) {
            continue;
          }
          if (isRealVideoPlayerContainer(el, el.getBoundingClientRect())) {
            continue;
          }

          const style = win.getComputedStyle(el);
          const isFloating =
            style.position === 'fixed' || style.position === 'sticky' || style.position === 'absolute';
          if (!isFloating) continue;

          const tokens = `${el.id} ${typeof el.className === 'string' ? el.className : ''}`;
          if (FLOATING_AD_TOKEN_PATTERN.test(tokens)) {
            trackHide(el, 'Floating ad banner');
            handledInPass.add(el);
            blockedAds++;
            continue;
          }

          if (style.position === 'fixed' || style.position === 'sticky') {
            const zIndex = parseInt(style.zIndex, 10) || 0;
            const rect = el.getBoundingClientRect();
            const isSmallLayoutFallback = rect.width === 0 && rect.height === 0;
            const isBottomOrTopStrip =
              isSmallLayoutFallback ||
              (rect.height >= 36 &&
                rect.height <= 200 &&
                rect.width >= Math.min(280, vw * 0.35) &&
                (rect.bottom >= vh - 60 || rect.top <= 60));
            const isCornerBox =
              !isSmallLayoutFallback &&
              rect.width >= 120 &&
              rect.width <= 400 &&
              rect.height >= 50 &&
              rect.height <= 340 &&
              zIndex >= 50;

            if (!isBottomOrTopStrip && !isCornerBox) continue;

            const text = (el.textContent ?? '').trim();
            const hasBettingOrAdCopy =
              text.length <= 500 &&
              (AD_NETWORK_OR_AFFILIATE_PATTERN.test(text) || hasExplicitAdBadge(el));
            const hasAdMediaLink = hasAdNetworkOrAffiliateLink(el, currentUrl);

            let hasBettingImg = false;
            if (!hasAdMediaLink) {
              const imgs = el.querySelectorAll<HTMLImageElement>('img');
              for (const img of imgs) {
                const imgMeta = `${img.src || ''} ${img.alt || ''}`;
                if (AD_NETWORK_OR_AFFILIATE_PATTERN.test(imgMeta)) {
                  hasBettingImg = true;
                  break;
                }
              }
            }

            if (hasBettingOrAdCopy || hasAdMediaLink || hasBettingImg) {
              trackHide(el, 'Sticky ad banner');
              handledInPass.add(el);
              blockedAds++;
            }
          }
        }
      }

      // 4. In-page cross-origin betting/gambling/ad-network banner links
      const extLinks = doc.querySelectorAll<HTMLAnchorElement>('a[href^="http"]');
      for (const link of extLinks) {
        if (link.hasAttribute('data-webbroom-ui') || link.closest('[data-webbroom-ui]')) continue;
        if (link.closest('[data-webbroom-hidden]')) continue;
        if (currentUrl && isSameSiteOrigin(link.href, currentUrl)) continue;

        const img = link.querySelector<HTMLImageElement>('img');
        const combined = `${link.href} ${img?.src ?? ''} ${img?.alt ?? ''} ${(link.textContent ?? '').slice(0, 120)}`;
        if (AD_NETWORK_OR_AFFILIATE_PATTERN.test(combined)) {
          const parent = link.parentElement;
          const target =
            parent &&
            parent.tagName !== 'BODY' &&
            parent.tagName !== 'MAIN' &&
            parent.querySelectorAll('a[href]').length === 1 &&
            !parent.querySelector('video, article, nav, header')
              ? parent
              : link;

          if (!handledInPass.has(target)) {
            trackHide(target, 'External ad banner');
            handledInPass.add(target);
            blockedAds++;
          }
        }
      }

      // 4b. Dynamic On-Device Ad-vs-Content Classifier (protects carousels, movie cards & players; hides high-confidence ad boxes & promo banners)
      if (win && doc.body) {
        const displayBoxes = doc.querySelectorAll<HTMLElement>('div, li, aside, section, ins');
        for (const box of displayBoxes) {
          if (
            box.hasAttribute('data-webbroom-ui') ||
            box.closest('[data-webbroom-ui]') ||
            box.closest('[data-webbroom-hidden]') ||
            handledInPass.has(box)
          ) {
            continue;
          }

          const verdict = classifyDisplayElement(box, win, currentUrl);
          if (verdict.isAd) {
            const rect = box.getBoundingClientRect();
            const isLeaderboard = rect.width >= 680;
            const target = isLeaderboard ? box : findSinglePurposeWrapper(box);
            trackHide(target, isLeaderboard ? 'Leaderboard ad banner' : 'Display ad box');
            handledInPass.add(target);
            if (target !== box) {
              handledInPass.add(box);
            }
            blockedAds++;
          }
        }

        // 4c. In-player promotional overlay strips ("Click here to watch the full scene!")
        const promoOverlays = doc.querySelectorAll<HTMLElement>('div, a, section');
        for (const overlay of promoOverlays) {
          if (
            overlay.hasAttribute('data-webbroom-ui') ||
            overlay.closest('[data-webbroom-ui]') ||
            overlay.closest('[data-webbroom-hidden]') ||
            handledInPass.has(overlay)
          ) {
            continue;
          }
          if (overlay.querySelector('video, input, [role="slider"]')) continue;
          const txt = (overlay.textContent ?? '').trim();
          if (txt.length < 12 || txt.length > 120) continue;
          if (!PLAYER_PROMO_OVERLAY_TEXT.test(txt)) continue;

          const style = win.getComputedStyle(overlay);
          if (style.position === 'absolute' || style.position === 'fixed') {
            trackHide(overlay, 'Player promo overlay');
            handledInPass.add(overlay);
            blockedAds++;
          }
        }

        // 4d. Strict VAST / Pre-Roll Video Ad Skipper (hard-vetoes movies/long videos & generic Skip 10s / Skip Intro controls!)
        const handlePrerollVideo = (video: HTMLVideoElement): boolean => {
          if (video.closest('[data-webbroom-hidden]')) return false;
          const adState = classifyVideoAdState(video, win);

          if (adState.isAd) {
            if (!preAdMutedState.has(video)) {
              preAdMutedState.set(video, video.muted);
            }
            activePrerollVideos.add(video);

            try {
              video.muted = true;
              if (Number.isFinite(video.duration) && video.duration > 0 && video.duration <= 90) {
                video.currentTime = Math.max(0, video.duration - 0.05);
              } else {
                video.playbackRate = 16;
              }
            } catch {
              // Ignore media seek restriction
            }

            if (adState.skipButton) {
              adState.skipButton.click();
            }
            return true;
          }

          if (activePrerollVideos.has(video)) {
            restoreVideoAfterAd(video);
          }
          return false;
        };

        const videos = doc.querySelectorAll<HTMLVideoElement>('video');
        for (const video of videos) {
          if (!boundPrerollVideos.has(video)) {
            boundPrerollVideos.add(video);
            const onMediaEvent = () => {
              if (doc.documentElement?.getAttribute('data-webbroom-cosmetic') === '1') {
                handlePrerollVideo(video);
              }
            };
            video.addEventListener('loadedmetadata', onMediaEvent);
            video.addEventListener('durationchange', onMediaEvent);
            video.addEventListener('play', onMediaEvent);
            video.addEventListener('timeupdate', onMediaEvent);
          }
          if (handlePrerollVideo(video)) {
            blockedAds++;
          }
        }
      }
    } else if (hiddenCosmetic.size > 0 || blankedSubframeRoot || activePrerollVideos.size > 0) {
      restoreBucket(hiddenCosmetic);
      if (blankedSubframeRoot) {
        doc.documentElement?.style.removeProperty('display');
        blankedSubframeRoot = false;
      }
      for (const vid of activePrerollVideos) {
        restoreVideoAfterAd(vid);
      }
    }

    // 5. Anti-Adblock Modal Wall (Text + Image-Based), Slim Warning Bar, Forced Blur & Scroll-Lock Bypass
    if (settings.adBlock.antiAdblockBypass && win && doc.body) {
      for (const prev of hiddenAntiAdblock) {
        if (prev.style.display !== 'none') {
          prev.style.setProperty('display', 'none', 'important');
        }
        handledInPass.add(prev);
        blockedAds++;
      }

      const vw = win.innerWidth || 1280;
      const vh = win.innerHeight || 720;
      let dismissedAnyWall = hiddenAntiAdblock.size > 0;

      // Detect if the page currently has a blurred main container or backdrop-blur overlay
      let pageHasBlurredContent = false;
      const blurCheckNodes = doc.querySelectorAll<HTMLElement>(
        'body, main, #content, #app, #root, body > div, body > section',
      );
      for (const n of blurCheckNodes) {
        const s = win.getComputedStyle(n);
        const f = s.filter || '';
        const bf = (s as unknown as { backdropFilter?: string }).backdropFilter || '';
        if (f.includes('blur') || bf.includes('blur')) {
          pageHasBlurredContent = true;
          break;
        }
      }

      // 5a. Known commercial anti-adblock roots (FundingChoices, Admiral, generic adblock modals)
      const knownWalls = doc.querySelectorAll<HTMLElement>(KNOWN_ANTI_ADBLOCK_WALL_SELECTORS);
      for (const wall of knownWalls) {
        if (wall.hasAttribute('data-webbroom-ui') || handledInPass.has(wall)) continue;
        if (isEmptyOrOffscreenBait(wall, win)) continue;
        trackHide(wall, 'Anti-adblock wall', 'antiAdblock');
        handledInPass.add(wall);
        blockedAds++;
        dismissedAnyWall = true;
      }

      // 5b. Generic fixed/modal anti-adblock walls (text-based, image-based, & slim top warning bars)
      const modalCandidates = doc.querySelectorAll<HTMLElement>(
        'div, section, aside, dialog, [role="dialog"], [role="alertdialog"]',
      );

      for (const el of modalCandidates) {
        if (
          el.hasAttribute('data-webbroom-ui') ||
          el.closest('[data-webbroom-ui]') ||
          handledInPass.has(el)
        ) {
          continue;
        }
        if (el.dataset.webbroomHidden !== undefined && !isOwnedHidden(el)) continue;
        if (el.tagName === 'BODY' || el.tagName === 'MAIN' || el.querySelector('video')) {
          continue;
        }

        const style = win.getComputedStyle(el);
        const zIndex = parseInt(style.zIndex, 10) || 0;
        const isOverlay =
          style.position === 'fixed' ||
          el.getAttribute('role') === 'dialog' ||
          el.getAttribute('role') === 'alertdialog' ||
          el.tagName === 'DIALOG';

        if (!isOverlay) continue;
        if (style.position === 'fixed' && zIndex < 50 && el.tagName !== 'DIALOG') continue;

        const text = (el.textContent ?? '').trim();
        const isTextWall = isAntiAdblockModalText(text);
        const isImageWall = hasAntiAdblockImage(el);
        const isBlurredImageOverlay =
          pageHasBlurredContent &&
          zIndex >= 500 &&
          el.querySelector('img') !== null &&
          text.length <= 120 &&
          el.querySelector('form, input[type="password"]') === null;

        if (!isTextWall && !isImageWall && !isBlurredImageOverlay) continue;

        const rect = el.getBoundingClientRect();
        const isSlimAlertBar =
          isTextWall &&
          rect.height > 0 &&
          rect.height <= 120 &&
          rect.width >= vw * 0.4;
        const isSignificant =
          isSlimAlertBar ||
          isImageWall ||
          isBlurredImageOverlay ||
          el.tagName === 'DIALOG' ||
          el.getAttribute('role') === 'dialog' ||
          el.getAttribute('role') === 'alertdialog' ||
          (rect.width >= vw * 0.25 && rect.height >= vh * 0.15) ||
          (rect.width === 0 && rect.height === 0);

        if (isSignificant) {
          trackHide(el, 'Anti-adblock wall', 'antiAdblock');
          handledInPass.add(el);
          blockedAds++;
          dismissedAnyWall = true;
        }
      }

      // 5c. In-flow slim anti-adblock notice bars (e.g. "If you are having issues with video playback, please try disabling Adblock...")
      const inFlowBars = doc.querySelectorAll<HTMLElement>('div, section, aside, p');
      for (const bar of inFlowBars) {
        if (
          bar.hasAttribute('data-webbroom-ui') ||
          bar.closest('[data-webbroom-ui]') ||
          bar.closest('[data-webbroom-hidden]') ||
          handledInPass.has(bar)
        ) {
          continue;
        }
        if (bar.tagName === 'BODY' || bar.tagName === 'MAIN') continue;
        if (bar.querySelector('video, main, article, nav, header, form')) continue;

        const txt = (bar.textContent ?? '').trim();
        if (txt.length < 18 || txt.length > 260) continue;
        if (!isAntiAdblockModalText(txt)) continue;

        // Only hide the tightest banner container (skip huge layout wrappers)
        const rect = bar.getBoundingClientRect();
        const isSmallLayoutFallback = rect.width === 0 && rect.height === 0;
        const isSlimStrip =
          isSmallLayoutFallback ||
          (rect.height >= 16 && rect.height <= 160 && rect.width >= vw * 0.25);
        if (!isSlimStrip) continue;

        // Prefer hiding the immediate slim bar rather than a deeply nested inner <span> (never hide <header>/<nav>!)
        const parent = bar.parentElement;
        const target =
          parent &&
          parent.tagName !== 'BODY' &&
          parent.tagName !== 'MAIN' &&
          parent.tagName !== 'HEADER' &&
          parent.tagName !== 'NAV' &&
          !parent.querySelector('video, main, article, nav, header, form') &&
          (parent.textContent ?? '').trim().length <= 260
            ? parent
            : bar;

        if (!handledInPass.has(target)) {
          trackHide(target, 'Anti-adblock notice bar', 'antiAdblock');
          handledInPass.add(target);
          blockedAds++;
        }
      }

      if (dismissedAnyWall) {
        if (win.getComputedStyle(doc.body).overflow === 'hidden') {
          doc.body.style.setProperty('overflow', 'auto', 'important');
          unlockedBodyScroll = true;
        }
        if (win.getComputedStyle(doc.documentElement).overflow === 'hidden') {
          doc.documentElement.style.setProperty('overflow', 'auto', 'important');
          unlockedBodyScroll = true;
        }

        const contentNodes = doc.querySelectorAll<HTMLElement>(
          'body, main, #content, #app, #root, body > div, body > section',
        );
        for (const node of contentNodes) {
          if (handledInPass.has(node) || node.hasAttribute('data-webbroom-ui')) continue;
          const s = win.getComputedStyle(node);
          const bf = (s as unknown as { backdropFilter?: string }).backdropFilter || '';
          const nodeTokens = `${node.id} ${typeof node.className === 'string' ? node.className : ''}`;
          const nodeText = (node.textContent ?? '').trim();
          const rect = node.getBoundingClientRect();
          const isFullscreenBackdrop =
            s.position === 'fixed' &&
            nodeText.length <= 20 &&
            node.querySelector('video, main, form, article, nav, header') === null &&
            ((rect.width >= vw * 0.85 && rect.height >= vh * 0.85) ||
              (rect.width === 0 && rect.height === 0)) &&
            (bf.includes('blur') || BACKDROP_TOKEN_PATTERN.test(nodeTokens));

          if (isFullscreenBackdrop) {
            trackHide(node, 'Anti-adblock backdrop', 'antiAdblock');
            handledInPass.add(node);
            blockedAds++;
            continue;
          }

          if (s.filter && s.filter.includes('blur')) {
            node.style.setProperty('filter', 'none', 'important');
            node.style.setProperty('pointer-events', 'auto', 'important');
            node.style.setProperty('user-select', 'auto', 'important');
            unblurredElements.add(node);
          }
        }
      }
    } else if (hiddenAntiAdblock.size > 0) {
      restoreBucket(hiddenAntiAdblock);
    }

    return blockedAds;
  };

  return {
    syncGates,
    scan,
    reset,
  };
}

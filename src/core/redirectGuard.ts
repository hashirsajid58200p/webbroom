const TRUSTED_AUTH_HOSTS = new Set([
  'accounts.google.com',
  'appleid.apple.com',
  'github.com',
  'login.microsoftonline.com',
  'login.live.com',
  'auth0.com',
  'id.twitch.tv',
  'discord.com',
  'paypal.com',
  'checkout.stripe.com',
]);

const KNOWN_CLICKUNDER_URL_PATTERN =
  /(?:[?&](?:tag|subid|source|type|campaign)=[^&]*(?:clickunder|popunder)|\/www\/delivery\/|(?:^|\/\/)(?:www\.)?1xlite-\d+\.|adsboosters\.|popads\.net|popcash\.net|propellerads\.|propellerclick\.|onclickalgo\.|onclickmax\.|clickadu\.|adsterra\.|monetag\.|hilltopads\.|profitablegate\.|highperformanceformat\.|effectivegatecpm\.|highcpmgate\.|ad-maven\.|bidgear\.|clickaine\.)/i;

const FIRST_PARTY_AD_POPUP_PATH =
  /(?:^\/www\/delivery\/|^\/adclick|^\/track\/click|^\/popunder|^\/clickunder)/i;

const KNOWN_REDIRECT_WRAPPER_PARAMS: Array<{
  hostPattern: RegExp;
  pathPattern: RegExp;
  param: string;
}> = [
  { hostPattern: /^l\.facebook\.com$/i, pathPattern: /^\/l\.php$/i, param: 'u' },
  { hostPattern: /^lm\.facebook\.com$/i, pathPattern: /^\/l\.php$/i, param: 'u' },
  { hostPattern: /^l\.instagram\.com$/i, pathPattern: /^\/$/i, param: 'u' },
  { hostPattern: /^(?:www\.)?google\.[a-z.]+$/i, pathPattern: /^\/url$/i, param: 'q' },
  { hostPattern: /^(?:www\.)?google\.[a-z.]+$/i, pathPattern: /^\/url$/i, param: 'url' },
  { hostPattern: /^out\.reddit\.com$/i, pathPattern: /^\/t3_/i, param: 'url' },
  { hostPattern: /.*/, pathPattern: /^\/(?:out|go|redirect|away|exit|jump)\/?$/i, param: 'url' },
  { hostPattern: /.*/, pathPattern: /^\/(?:out|go|redirect|away|exit|jump)\/?$/i, param: 'to' },
  { hostPattern: /.*/, pathPattern: /^\/(?:out|go|redirect|away|exit|jump)\/?$/i, param: 'target' },
];

export interface LastClickContext {
  timestamp: number;
  wasAnchorClick: boolean;
  anchorHref: string | null;
  targetTag: string;
  wasTransparentOverlay: boolean;
}

export interface PopupBlockInput {
  targetUrl: string;
  currentUrl: string;
  now: number;
  lastClick: LastClickContext | null;
  trustedSites?: readonly string[];
  isSyntheticDetachedAnchor?: boolean;
}

export interface ProgrammaticAnchorInput {
  targetUrl: string;
  targetAttr: string;
  isConnected: boolean;
  currentUrl: string;
  now: number;
  lastClick: LastClickContext | null;
  trustedSites?: readonly string[];
}

export interface FormSubmitInput {
  actionUrl: string;
  targetAttr: string;
  currentUrl: string;
  now: number;
  lastClick: LastClickContext | null;
  wasSubmitControlInForm: boolean;
  trustedSites?: readonly string[];
}

export interface PopupBlockDecision {
  block: boolean;
  reason: string;
  targetHost: string;
}

export interface OverlayMetrics {
  position: string;
  zIndex: number;
  opacity: number;
  backgroundColor: string;
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
  textLength: number;
  hasMediaOrControls: boolean;
  coversMediaElement: boolean;
}

function getRegistrableHost(hostname: string): string {
  const clean = hostname.toLowerCase().replace(/^www\./, '');
  const parts = clean.split('.');
  if (parts.length <= 2) return clean;
  // Handle common 2-part ccTLDs like co.uk, com.pk, com.au
  const secondLast = parts[parts.length - 2] ?? '';
  if (['co', 'com', 'org', 'net', 'gov', 'edu'].includes(secondLast) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return parts.slice(-2).join('.');
}

export function isSameSiteOrigin(urlA: string, urlB: string): boolean {
  try {
    const a = new URL(urlA);
    const b = new URL(urlB);
    return getRegistrableHost(a.hostname) === getRegistrableHost(b.hostname);
  } catch {
    return false;
  }
}

export function isTrustedAuthHost(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    for (const trusted of TRUSTED_AUTH_HOSTS) {
      if (host === trusted || host.endsWith(`.${trusted}`)) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

export function isKnownClickunderUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  return KNOWN_CLICKUNDER_URL_PATTERN.test(rawUrl);
}

export function isSiteTrusted(
  currentUrl: string,
  trustedSites: readonly string[] = [],
): boolean {
  try {
    const host = new URL(currentUrl).hostname.toLowerCase().replace(/^www\./, '');
    return trustedSites.some((site) => {
      const clean = site.trim().toLowerCase().replace(/^www\./, '');
      return clean.length > 0 && (host === clean || host.endsWith(`.${clean}`));
    });
  } catch {
    return false;
  }
}

/**
 * Decides whether a `window.open()` or synthetic anchor navigation is a popunder / click-hijack.
 */
export function shouldBlockPopupOpen(input: PopupBlockInput): PopupBlockDecision {
  const {
    targetUrl,
    currentUrl,
    now,
    lastClick,
    trustedSites = [],
    isSyntheticDetachedAnchor = false,
  } = input;

  if (isSiteTrusted(currentUrl, trustedSites)) {
    return { block: false, reason: 'Trusted site', targetHost: '' };
  }

  let resolvedTarget: URL;
  try {
    resolvedTarget = new URL(targetUrl || 'about:blank', currentUrl);
  } catch {
    return { block: true, reason: 'Malformed redirect target', targetHost: 'unknown' };
  }

  const targetHost = resolvedTarget.hostname.toLowerCase() || 'about:blank';

  // Block detached programmatic `<a target="_blank">.click()` to external domains
  if (isSyntheticDetachedAnchor && !isTrustedAuthHost(resolvedTarget.href)) {
    return {
      block: true,
      reason: 'Blocked hidden script redirect',
      targetHost,
    };
  }

  // Always block known clickunder / rotating betting popunder / first-party ad-redirect URLs
  if (
    isKnownClickunderUrl(resolvedTarget.href) ||
    FIRST_PARTY_AD_POPUP_PATH.test(resolvedTarget.pathname)
  ) {
    return {
      block: true,
      reason: 'Blocked clickunder redirect',
      targetHost,
    };
  }

  // Allow OAuth/SSO & payment flows
  if (isTrustedAuthHost(resolvedTarget.href)) {
    return { block: false, reason: 'Trusted auth host', targetHost };
  }

  // Block `about:blank` popunder shells even during anchor clicks (classic clickunder trick: open blank -> set location)
  if (resolvedTarget.href === 'about:blank' || !targetUrl.trim()) {
    return {
      block: true,
      reason: 'Blocked blank popunder shell',
      targetHost: 'about:blank',
    };
  }

  // Allow legitimate same-site navigation — EXCEPT video-player click-hijack interstitial popups
  if (
    resolvedTarget.protocol.startsWith('http') &&
    isSameSiteOrigin(resolvedTarget.href, currentUrl)
  ) {
    const isVideoClickHijack =
      lastClick &&
      now - lastClick.timestamp <= 1200 &&
      !lastClick.wasAnchorClick &&
      lastClick.targetTag === 'VIDEO';
    if (isVideoClickHijack) {
      return {
        block: true,
        reason: 'Blocked video click-hijack popup',
        targetHost,
      };
    }
    return { block: false, reason: 'Same-site navigation', targetHost };
  }

  // No recent click at all -> unsolicited script popup
  if (!lastClick || now - lastClick.timestamp > 1200) {
    return {
      block: true,
      reason: 'Blocked unsolicited popup',
      targetHost,
    };
  }

  // User clicked on a transparent overlay trap
  if (lastClick.wasTransparentOverlay) {
    return {
      block: true,
      reason: 'Blocked transparent overlay click-hijack',
      targetHost,
    };
  }

  // User clicked a real `<a href>` whose destination matches the opened host -> allow
  if (lastClick.wasAnchorClick && lastClick.anchorHref) {
    if (isSameSiteOrigin(lastClick.anchorHref, resolvedTarget.href)) {
      return { block: false, reason: 'Explicit link click', targetHost };
    }
    return {
      block: true,
      reason: 'Blocked hijacked link redirect',
      targetHost,
    };
  }

  // User clicked non-link content (video player, text, div, canvas, body) and script tried to open an external site -> classic click-hijack!
  return {
    block: true,
    reason: `Blocked click-hijack on <${lastClick.targetTag.toLowerCase()}>`,
    targetHost,
  };
}

/**
 * Decides whether a programmatic `HTMLAnchorElement.prototype.click()` (connected OR detached)
 * is a clickunder/popunder hijack.
 */
export function shouldBlockProgrammaticAnchorClick(
  input: ProgrammaticAnchorInput,
): PopupBlockDecision {
  const {
    targetUrl,
    targetAttr,
    isConnected,
    currentUrl,
    now,
    lastClick,
    trustedSites = [],
  } = input;

  if (isSiteTrusted(currentUrl, trustedSites)) {
    return { block: false, reason: 'Trusted site', targetHost: '' };
  }

  if (!targetUrl || targetUrl.startsWith('javascript:') || targetUrl.startsWith('#')) {
    return { block: false, reason: 'Non-navigation anchor', targetHost: '' };
  }

  let resolvedTarget: URL;
  try {
    resolvedTarget = new URL(targetUrl, currentUrl);
  } catch {
    return { block: false, reason: 'Unparseable anchor href', targetHost: '' };
  }

  if (!resolvedTarget.protocol.startsWith('http')) {
    return { block: false, reason: 'Non-HTTP scheme', targetHost: '' };
  }

  const targetHost = resolvedTarget.hostname.toLowerCase();

  if (isKnownClickunderUrl(resolvedTarget.href)) {
    return { block: true, reason: 'Blocked clickunder anchor', targetHost };
  }

  if (isTrustedAuthHost(resolvedTarget.href)) {
    return { block: false, reason: 'Trusted auth host', targetHost };
  }

  if (isSameSiteOrigin(resolvedTarget.href, currentUrl)) {
    return { block: false, reason: 'Same-site anchor click', targetHost };
  }

  // External target opened programmatically via detached OR temporary connected anchor
  const opensNewContext = targetAttr === '_blank' || targetAttr === '_top';
  if (!isConnected && opensNewContext) {
    return { block: true, reason: 'Blocked hidden script redirect', targetHost };
  }

  // Connected programmatic anchor opening an external domain that does NOT match what the user clicked
  if (opensNewContext) {
    const recentClick = lastClick && now - lastClick.timestamp <= 1200 ? lastClick : null;
    if (
      recentClick?.wasAnchorClick &&
      recentClick.anchorHref &&
      isSameSiteOrigin(recentClick.anchorHref, resolvedTarget.href)
    ) {
      return { block: false, reason: 'Matches clicked anchor', targetHost };
    }
    return { block: true, reason: 'Blocked connected clickunder anchor', targetHost };
  }

  return { block: false, reason: 'In-tab anchor click', targetHost };
}

/**
 * Decides whether a programmatic `<form target="_blank">.submit()` is a popunder hijack.
 */
export function shouldBlockFormSubmit(input: FormSubmitInput): PopupBlockDecision {
  const {
    actionUrl,
    targetAttr,
    currentUrl,
    wasSubmitControlInForm,
    trustedSites = [],
  } = input;

  if (isSiteTrusted(currentUrl, trustedSites)) {
    return { block: false, reason: 'Trusted site', targetHost: '' };
  }

  let resolvedAction: URL;
  try {
    resolvedAction = new URL(actionUrl || currentUrl, currentUrl);
  } catch {
    return { block: false, reason: 'Invalid form action', targetHost: '' };
  }

  const targetHost = resolvedAction.hostname.toLowerCase();

  if (isKnownClickunderUrl(resolvedAction.href)) {
    return { block: true, reason: 'Blocked clickunder form submit', targetHost };
  }

  if (isTrustedAuthHost(resolvedAction.href) || isSameSiteOrigin(resolvedAction.href, currentUrl)) {
    return { block: false, reason: 'Same-site or auth form', targetHost };
  }

  if ((targetAttr === '_blank' || targetAttr === '_top') && !wasSubmitControlInForm) {
    return { block: true, reason: 'Blocked hidden form popunder', targetHost };
  }

  return { block: false, reason: 'Explicit form submit', targetHost };
}

function isTransparentColor(bg: string): boolean {
  const normalized = bg.trim().toLowerCase();
  if (!normalized || normalized === 'transparent' || normalized === 'none') return true;
  const rgba = /^rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([0-9.]+)\s*\)$/.exec(normalized);
  if (rgba?.[1]) {
    return parseFloat(rgba[1]) <= 0.08;
  }
  return false;
}

/**
 * Pure heuristic identifying invisible full-screen or video-covering click-jack overlays.
 */
export function isSuspiciousOverlay(metrics: OverlayMetrics): boolean {
  const isPositioned = metrics.position === 'fixed' || metrics.position === 'absolute';
  if (!isPositioned) return false;
  if (metrics.zIndex < 900) return false;
  if (metrics.hasMediaOrControls) return false;
  if (metrics.textLength > 4) return false;

  const isInvisible = metrics.opacity <= 0.08 || isTransparentColor(metrics.backgroundColor);
  if (!isInvisible) return false;

  const widthRatio = metrics.viewportWidth > 0 ? metrics.width / metrics.viewportWidth : 0;
  const heightRatio = metrics.viewportHeight > 0 ? metrics.height / metrics.viewportHeight : 0;
  const coversViewport = widthRatio >= 0.55 && heightRatio >= 0.55;

  return coversViewport || metrics.coversMediaElement;
}

/**
 * Unwraps known redirect/bounce wrapper URLs into their clean direct destination URL.
 */
export function unwrapRedirectUrl(rawHref: string): string | null {
  let url: URL;
  try {
    url = new URL(rawHref);
  } catch {
    return null;
  }

  for (const rule of KNOWN_REDIRECT_WRAPPER_PARAMS) {
    if (rule.hostPattern.test(url.hostname) && rule.pathPattern.test(url.pathname)) {
      const target = url.searchParams.get(rule.param);
      if (target && /^https?:\/\//i.test(target)) {
        try {
          const parsed = new URL(target);
          return parsed.toString();
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

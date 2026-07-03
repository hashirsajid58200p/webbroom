import { wrapNativeFn } from './proxyWrapper';

const installedWindows = new WeakSet<Window>();

export const TRANSPARENT_2X2_GIF_DATA_URI =
  'data:image/gif;base64,R0lGODlhAgACAIAAAAAAAAAAACH5BAEAAAAALAAAAAACAAIAAAIChFEAOw==';

const AD_BAIT_FETCH_PATTERN =
  /(?:pagead2\.googlesyndication\.com\/|googleads\.g\.doubleclick\.net\/|securepubads\.g\.doubleclick\.net\/|pubads\.g\.doubleclick\.net\/|static\.doubleclick\.net\/|googletagservices\.com\/tag\/js\/gpt\.js|adservice\.google\.com\/|c\.amazon-adsystem\.com\/aax2\/apstag\.js|adserver\.adblockanalytics\.com\/|\/vast(?:\.xml|\?|\/)|[?&]vast=|fundingchoicesmessages\.google\.com|getadmiral\.com|admiral\.com|fuckadblock|blockadblock|detectadblock|sniffadblock|\/(?:ads|ad|adframe|adbanner|prebid|advert|adverts|show_ads)\.js(?:\?|$))/i;

const VAST_XML_URL_PATTERN = /(?:\/vast(?:\.xml|\?|\/)|[?&]vast=)/i;

const AD_BAIT_IMAGE_PATTERN =
  /(?:(?:googleads|pubads|securepubads|static|ad)\.g?\.?doubleclick\.net\/|(?:pagead2|tpc)\.googlesyndication\.com\/|adservice\.google\.com\/|pixel\.advertising\.com\/|adblockanalytics\.com\/ad-choices\.png|#[^#]*(?:\.adplacement=|\/deliverads\.|\/ads_gallery\/ad|ad=com_ads&))/i;

const SHADOW_AD_MARKER_LEAF = /^(?:#?ad|ads|advertisement|adchoices|sponsored|promoted)$/i;

const SHADOW_AD_HREF_OR_SRC_PATTERN =
  /(?:doubleclick\.net|googlesyndication\.com|adsterra|popads\.net|propellerads|monetag|hilltopads|stake\.(?:com|bet|games))/i;

const SHADOW_AD_ATTR_PATTERN =
  /\b(?:adchoices|advertisement|sponsored|ad[-_]?badge|ad[-_]?label|ad[-_]?tag|promotedBadge)\b/i;

/**
 * Inspects a ShadowRoot (open OR closed) to determine whether it renders an injected ad creative.
 * Strictly preserves real video cards (carrying duration timestamps like `15:11`) and video players.
 */
export function isShadowRootAdContent(shadow: ShadowRoot, host: Element): boolean {
  if (host.hasAttribute('data-webbroom-ui') || host.closest('[data-webbroom-ui]')) {
    return false;
  }
  const hostTokens = `${host.id} ${typeof host.className === 'string' ? host.className : ''}`;
  if (/(?:player|video-js|jwplayer|plyr)/i.test(hostTokens)) {
    return false;
  }
  const hostRect = host.getBoundingClientRect?.();
  if (hostRect && (hostRect.width > 420 || hostRect.height > 360)) {
    return false;
  }
  if (shadow.querySelector('main, article, nav, header, form, [role="slider"]')) {
    return false;
  }
  const controlsVideo = shadow.querySelector<HTMLVideoElement>('video[controls]');
  if (controlsVideo) return false;

  const text = (shadow.textContent ?? '').trim();
  if (text.length > 260) return false;
  // Never hide real video cards showing a duration timestamp like 15:11 or 28:25
  if (/\b\d{1,2}:\d{2}\b/.test(text)) return false;

  const hasMedia =
    shadow.querySelector('a[href], img, iframe, video, canvas, picture') !== null ||
    /url\(["']?(?:blob:|data:image\/)/i.test(shadow.innerHTML);
  if (!hasMedia) return false;

  const links = shadow.querySelectorAll<HTMLAnchorElement>('a[href]');
  for (const link of links) {
    if (SHADOW_AD_HREF_OR_SRC_PATTERN.test(link.href)) return true;
  }

  const imgs = shadow.querySelectorAll<HTMLImageElement>('img');
  for (const img of imgs) {
    const src = img.getAttribute('src') ?? img.src ?? '';
    if (src.startsWith('blob:') || SHADOW_AD_HREF_OR_SRC_PATTERN.test(src)) return true;
  }

  const leaves = shadow.querySelectorAll('span, div, p, small, a, b, strong, img, svg');
  let checked = 0;
  for (const node of leaves) {
    if (++checked > 36) break;
    const attrMeta = `${node.getAttribute('title') ?? ''} ${node.getAttribute('aria-label') ?? ''} ${node.getAttribute('alt') ?? ''} ${typeof node.className === 'string' ? node.className : ''}`;
    if (SHADOW_AD_ATTR_PATTERN.test(attrMeta)) return true;
    if (node.children.length === 0) {
      const leafTxt = (node.textContent ?? '').trim();
      if (SHADOW_AD_MARKER_LEAF.test(leafTxt)) return true;
    }
  }

  return false;
}

const AD_TIMER_CALLBACK_PATTERN = /(?:initializeAdblockDetection|detectAdBlock|checkAdBlock)/i;

const ANTI_ADBLOCK_REDIRECT_PATH =
  /\/(?:adblock(?:er)?|disable[-_]?adblock(?:er)?|adblock[-_]?detected|anti[-_]?adblock)(?:\/|\?|$)/i;

/**
 * Pure helper detecting anti-adblock timer callbacks to neutralize safely.
 */
export function isAdTimerCallback(cb: unknown): boolean {
  if (!cb) return false;
  try {
    const src = typeof cb === 'string' ? cb : typeof cb === 'function' ? String(cb) : '';
    return src.length > 0 && AD_TIMER_CALLBACK_PATTERN.test(src);
  } catch {
    return false;
  }
}

/**
 * Pure helper identifying anti-adblock `fetch()` / `XMLHttpRequest` bait URLs
 * that websites probe to detect adblockers via network failures.
 */
export function isAdBaitUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  return AD_BAIT_FETCH_PATTERN.test(rawUrl);
}

/**
 * Pure helper identifying anti-adblock `new Image()` bait URLs (e.g. DoubleClick
 * `pagead/imgad` or antiblock.org fragment traps) that trigger `img.onerror` when blocked.
 */
export function isAdBaitImageUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  return AD_BAIT_IMAGE_PATTERN.test(rawUrl);
}

/**
 * Pure helper detecting self-redirects to anti-adblock error pages (e.g. `/adblock`).
 */
export function isAntiAdblockRedirectUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl, 'https://placeholder.invalid');
    return ANTI_ADBLOCK_REDIRECT_PATH.test(parsed.pathname);
  } catch {
    return ANTI_ADBLOCK_REDIRECT_PATH.test(rawUrl);
  }
}

export class NoopInlineAdBlockDetector {
  setOption(): this {
    return this;
  }
  check(): boolean {
    return false;
  }
  emitEvent(): this {
    return this;
  }
  clearEvent(): this {
    return this;
  }
  on(detected: boolean, fn?: () => void): this {
    if (!detected && typeof fn === 'function') {
      try {
        setTimeout(fn, 1);
      } catch {
        // Ignore callback error
      }
    }
    return this;
  }
  onDetected(_fn?: () => void): this {
    return this;
  }
  onNotDetected(fn?: () => void): this {
    return this.on(false, fn);
  }
}

/**
 * Installs MAIN-world stealth anti-adblock defenses at `document_start`:
 * 1. Locks standard canary globals (`canRunAds=true`, `adblock=false`, `adBlocked=false`, `hasAdblock=false`, etc.)
 * 2. Stubs inline `FuckAdBlock` / `BlockAdBlock` / `SniffAdBlock` & `googlefc`
 * 3. Defuses BOTH `fetch()` AND `XMLHttpRequest` ad-bait probes with clean `200 OK` responses
 * 4. Blocks JS self-redirects to `/adblock` walls
 */
export function installAntiAdblockDefuser(win: Window = window): void {
  if (installedWindows.has(win)) return;
  installedWindows.add(win);
  const g = win as unknown as Record<string, unknown>;

  const isActive = (): boolean => {
    const flag = win.document.documentElement?.getAttribute('data-webbroom-antiadblock');
    return flag !== '0';
  };

  // 1. Lock canary globals so adblock detectors always read "no adblock"
  const lockedGlobals: Record<string, boolean | number> = {
    canRunAds: true,
    noAdblock: true,
    showAds: true,
    isAdBlockActive: false,
    adblock: false,
    adBlocked: false,
    hasAdblock: false,
    adblockDetected: false,
    adBlockDetected: false,
    adBlockEnabled: false,
    google_ad_block: false,
  };
  for (const [key, fixedVal] of Object.entries(lockedGlobals)) {
    if (!(key in g)) {
      try {
        let userVal: unknown = fixedVal;
        Object.defineProperty(win, key, {
          configurable: true,
          enumerable: false,
          get() {
            return isActive() ? fixedVal : userVal;
          },
          set(next: unknown) {
            userVal = next;
          },
        });
      } catch {
        // Ignore restricted globals
      }
    }
  }

  // 2. Inline FuckAdBlock / BlockAdBlock / SniffAdBlock stubs
  const detectorInstance = new NoopInlineAdBlockDetector();
  const stubTargets: Array<[string, unknown]> = [
    ['FuckAdBlock', NoopInlineAdBlockDetector],
    ['BlockAdBlock', NoopInlineAdBlockDetector],
    ['SniffAdBlock', NoopInlineAdBlockDetector],
    ['fuckAdBlock', detectorInstance],
    ['blockAdBlock', detectorInstance],
    ['sniffAdBlock', detectorInstance],
  ];
  for (const [key, value] of stubTargets) {
    if (!(key in g)) {
      try {
        Object.defineProperty(win, key, {
          configurable: true,
          writable: true,
          enumerable: false,
          value,
        });
      } catch {
        // Ignore restricted properties
      }
    }
  }

  // 3. Defuse Google FundingChoices callback traps cleanly
  if (!('googlefc' in g)) {
    try {
      const fcStub: Record<string, unknown> = {
        callbackQueue: {
          push: () => 0,
        },
        controlledMessagingFunction: () => {},
      };
      Object.defineProperty(win, 'googlefc', {
        configurable: true,
        writable: true,
        enumerable: false,
        value: fcStub,
      });
    } catch {
      // Ignore
    }
  }

  // 4. Wrap `window.fetch` ONLY for ad-detector bait probes
  try {
    if (typeof win.fetch === 'function') {
      win.fetch = wrapNativeFn(
        win.fetch,
        (target, thisArg, args) => {
          const [input] = args;
          if (isActive()) {
            const rawUrl =
              typeof input === 'string'
                ? input
                : input instanceof URL
                  ? input.href
                  : typeof Request !== 'undefined' && input instanceof Request
                    ? input.url
                    : '';

            if (rawUrl && isAdBaitUrl(rawUrl)) {
              const isVastXml = VAST_XML_URL_PATTERN.test(rawUrl);
              return Promise.resolve(
                new Response(isVastXml ? '<VAST version="3.0"/>' : '/* ok */', {
                  status: 200,
                  statusText: 'OK',
                  headers: {
                    'content-type': isVastXml ? 'application/xml' : 'application/javascript',
                  },
                }),
              );
            }
          }
          return Reflect.apply(target, thisArg ?? win, args);
        },
        win,
      );
    }
  } catch {
    // Ignore read-only fetch in restricted sandboxes
  }

  // 5. Wrap `XMLHttpRequest` ONLY for ad-detector bait probes
  try {
    const XHR = (win as unknown as { XMLHttpRequest?: typeof XMLHttpRequest }).XMLHttpRequest;
    if (XHR?.prototype?.open && XHR?.prototype?.send) {
      const baitUrls = new WeakMap<XMLHttpRequest, string>();

      XHR.prototype.open = wrapNativeFn(
        XHR.prototype.open,
        (target, thisArg, args) => {
          const urlStr = String(args[1] ?? '');
          const xhrInst = thisArg as XMLHttpRequest;
          if (xhrInst && isActive() && isAdBaitUrl(urlStr)) {
            baitUrls.set(xhrInst, urlStr);
          } else if (xhrInst) {
            baitUrls.delete(xhrInst);
          }
          return Reflect.apply(target, thisArg, args);
        },
        win,
      );

      XHR.prototype.send = wrapNativeFn(
        XHR.prototype.send,
        (target, thisArg, args) => {
          const xhrInst = thisArg as XMLHttpRequest;
          if (xhrInst && isActive() && baitUrls.has(xhrInst)) {
            const baitUrl = baitUrls.get(xhrInst) ?? '';
            const isVastXml = VAST_XML_URL_PATTERN.test(baitUrl);
            const fakeBody = isVastXml ? '<VAST version="3.0"/>' : '/* ok */';
            try {
              Object.defineProperty(xhrInst, 'readyState', { configurable: true, get: () => 4 });
              Object.defineProperty(xhrInst, 'status', { configurable: true, get: () => 200 });
              Object.defineProperty(xhrInst, 'statusText', { configurable: true, get: () => 'OK' });
              Object.defineProperty(xhrInst, 'responseText', {
                configurable: true,
                get: () => fakeBody,
              });
              Object.defineProperty(xhrInst, 'response', {
                configurable: true,
                get: () => fakeBody,
              });
            } catch {
              // Fallback to native if non-configurable
            }
            setTimeout(() => {
              try {
                xhrInst.dispatchEvent(new Event('readystatechange'));
                xhrInst.dispatchEvent(new ProgressEvent('load'));
                xhrInst.dispatchEvent(new ProgressEvent('loadend'));
              } catch {
                // Ignore synthetic dispatch errors
              }
            }, 1);
            return;
          }
          return Reflect.apply(target, thisArg, args);
        },
        win,
      );
    }
  } catch {
    // Ignore XHR patch restriction
  }

  // 5b. Intercept `new Image()` / `<img>.src` ad-bait probes (e.g. DoubleClick `pagead/imgad`, `favicon.ico`)
  // and fulfill them with an inline 2x2 transparent GIF so `onload` fires with `width >= 2` and `onerror` never triggers
  try {
    const ImgCtor = (win as unknown as { HTMLImageElement?: typeof HTMLImageElement })
      .HTMLImageElement;
    if (ImgCtor?.prototype) {
      const srcDesc = Object.getOwnPropertyDescriptor(ImgCtor.prototype, 'src');
      if (srcDesc?.set && srcDesc.configurable) {
        const patchedImgSrcSet = wrapNativeFn(
          srcDesc.set,
          (target, thisArg, args) => {
            const urlStr = String(args[0] ?? '');
            if (isActive() && isAdBaitImageUrl(urlStr)) {
              return Reflect.apply(target, thisArg, [TRANSPARENT_2X2_GIF_DATA_URI]);
            }
            return Reflect.apply(target, thisArg, args);
          },
          win,
        );
        Object.defineProperty(ImgCtor.prototype, 'src', {
          configurable: true,
          enumerable: srcDesc.enumerable ?? true,
          get: srcDesc.get,
          set: patchedImgSrcSet,
        });
      }

      if (typeof ImgCtor.prototype.setAttribute === 'function') {
        ImgCtor.prototype.setAttribute = wrapNativeFn(
          ImgCtor.prototype.setAttribute,
          (target, thisArg, args) => {
            const [name, value] = args;
            if (
              isActive() &&
              typeof name === 'string' &&
              name.toLowerCase() === 'src' &&
              isAdBaitImageUrl(String(value ?? ''))
            ) {
              return Reflect.apply(target, thisArg, [name, TRANSPARENT_2X2_GIF_DATA_URI]);
            }
            return Reflect.apply(target, thisArg, args);
          },
          win,
        );
      }
    }
  } catch {
    // Ignore restricted HTMLImageElement prototype
  }

  // 6. Block JS self-redirects to `/adblock` error pages where Location prototype is configurable
  try {
    const locProto = Object.getPrototypeOf(win.location) as Location | null;
    if (locProto) {
      for (const methodName of ['assign', 'replace'] as const) {
        const desc = Object.getOwnPropertyDescriptor(locProto, methodName);
        if (desc?.configurable && typeof desc.value === 'function') {
          const origFn = desc.value as (url: string | URL) => void;
          const patchedLocFn = wrapNativeFn(
            origFn,
            (target, thisArg, args) => {
              if (isActive() && isAntiAdblockRedirectUrl(String(args[0] ?? ''))) {
                return;
              }
              return Reflect.apply(target, thisArg, args);
            },
            win,
          );
          Object.defineProperty(locProto, methodName, {
            configurable: true,
            value: patchedLocFn,
          });
        }
      }
    }
  } catch {
    // Location methods are non-configurable in some browsers; fail silently
  }

  // 7. Surgical `setTimeout` / `setInterval` defuser for anti-adblock detection timers
  try {
    if (typeof win.setTimeout === 'function') {
      win.setTimeout = wrapNativeFn(
        win.setTimeout,
        (target, thisArg, args) => {
          if (isActive() && isAdTimerCallback(args[0])) {
            return 0;
          }
          return Reflect.apply(target, thisArg ?? win, args);
        },
        win,
      );
    }

    if (typeof win.setInterval === 'function') {
      win.setInterval = wrapNativeFn(
        win.setInterval,
        (target, thisArg, args) => {
          if (isActive() && isAdTimerCallback(args[0])) {
            return 0;
          }
          return Reflect.apply(target, thisArg ?? win, args);
        },
        win,
      );
    }
  } catch {
    // Ignore timer patch restriction
  }

  // 8. `Element.prototype.attachShadow` inspector (catches closed/open Shadow DOM ad tiles)
  try {
    const ElCtor = (win as unknown as { Element?: typeof Element }).Element;
    if (ElCtor?.prototype?.attachShadow) {
      const isCosmeticEnabled = (): boolean =>
        win.document.documentElement?.getAttribute('data-webbroom-antiadblock') !== '0' &&
        win.document.documentElement?.getAttribute('data-webbroom-cosmetic') !== '0';

      const evaluateShadowHost = (host: Element, shadow: ShadowRoot) => {
        if (!isCosmeticEnabled()) return;
        if (!(host instanceof HTMLElement)) return;
        if (!isShadowRootAdContent(shadow, host)) return;

        host.setAttribute('data-webbroom-shadow-ad', '1');
        host.style.setProperty('display', 'none', 'important');
        const videos = shadow.querySelectorAll<HTMLVideoElement>('video');
        for (const v of videos) {
          try {
            v.muted = true;
            v.pause?.();
          } catch {
            // Ignore pause restriction
          }
        }
      };

      ElCtor.prototype.attachShadow = wrapNativeFn(
        ElCtor.prototype.attachShadow,
        (target, thisArg, args) => {
          const shadow = Reflect.apply(target, thisArg, args);
          const host = thisArg as Element;
          if (host && !host.hasAttribute('data-webbroom-ui') && !host.closest('[data-webbroom-ui]')) {
            try {
              let scheduled = false;
              const checkSoon = () => {
                if (scheduled) return;
                scheduled = true;
                queueMicrotask(() => {
                  scheduled = false;
                  evaluateShadowHost(host, shadow);
                });
              };
              if (typeof MutationObserver === 'function') {
                const observer = new MutationObserver(checkSoon);
                observer.observe(shadow, {
                  childList: true,
                  subtree: true,
                  attributes: true,
                  attributeFilter: ['src', 'href', 'style', 'class'],
                });
              }
              checkSoon();
            } catch {
              // Never interfere with legitimate Shadow DOM creation
            }
          }
          return shadow;
        },
        win,
      );
    }
  } catch {
    // Ignore restricted Element.prototype
  }
}

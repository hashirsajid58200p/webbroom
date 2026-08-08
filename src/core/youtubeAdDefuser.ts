import { wrapNativeFn } from './proxyWrapper';

const installedWindows = new WeakSet<Window>();

const AD_PAYLOAD_KEYS = [
  'adPlacements',
  'playerAds',
  'adSlots',
  'adBreakParams',
  'adBreakHeartbeatParams',
  'companionSlots',
] as const;

const AD_RENDERER_KEYS = new Set([
  'adSlotRenderer',
  'promotedSparklesWebRenderer',
  'inFeedAdLayoutRenderer',
  'actionCompanionAdRenderer',
  'imageCompanionAdRenderer',
  'playerLegacyDesktopWatchAdsRenderer',
  'promotedVideoRenderer',
  'bannerPromoRenderer',
  'mastheadAdV3Renderer',
  'mealbarPromoRenderer',
]);

const FAST_AD_JSON_MARKER =
  /(?:adPlacements|playerAds|adSlots|adBreakParams|adSlotRenderer|actionCompanionAdRenderer|engagement-panel-ads|promotedSparklesWebRenderer|inFeedAdLayoutRenderer)/;

function isAdItemObject(item: unknown): boolean {
  if (!item || typeof item !== 'object') return false;
  const rec = item as Record<string, unknown>;
  for (const key of AD_RENDERER_KEYS) {
    if (key in rec) return true;
  }
  const ep = rec.engagementPanelSectionListRenderer as Record<string, unknown> | undefined;
  if (ep && ep.targetId === 'engagement-panel-ads') return true;
  const richItem = rec.richItemRenderer as Record<string, unknown> | undefined;
  if (richItem?.content && typeof richItem.content === 'object') {
    const content = richItem.content as Record<string, unknown>;
    if ('adSlotRenderer' in content || 'inFeedAdLayoutRenderer' in content) {
      return true;
    }
  }
  return false;
}

function stripYouTubeAdFieldsInternal(
  payload: unknown,
  seen: WeakSet<object>,
  depth: number,
): void {
  if (!payload || typeof payload !== 'object' || depth > 14) return;
  if (seen.has(payload)) return;
  seen.add(payload);

  if (Array.isArray(payload)) {
    for (let i = payload.length - 1; i >= 0; i--) {
      if (isAdItemObject(payload[i])) {
        payload.splice(i, 1);
      } else {
        stripYouTubeAdFieldsInternal(payload[i], seen, depth + 1);
      }
    }
    return;
  }

  const record = payload as Record<string, unknown>;
  for (const key of AD_PAYLOAD_KEYS) {
    if (key in record) {
      if (key === 'adBreakHeartbeatParams' || key === 'adBreakParams') {
        delete record[key];
      } else {
        record[key] = [];
      }
    }
  }

  for (const key of AD_RENDERER_KEYS) {
    if (key in record) {
      delete record[key];
    }
  }

  // Recurse into known container branches (keeps traversal super fast on large ytInitialData trees)
  for (const [key, val] of Object.entries(record)) {
    if (!val || typeof val !== 'object') continue;
    if (
      Array.isArray(val) ||
      key === 'playerResponse' ||
      key === 'response' ||
      key === 'contents' ||
      key === 'twoColumnWatchNextResults' ||
      key === 'secondaryResults' ||
      key === 'engagementPanels' ||
      key === 'playerOverlays' ||
      key === 'results' ||
      key === 'tabs' ||
      key === 'tabRenderer' ||
      key === 'content' ||
      key === 'sectionListRenderer' ||
      key === 'richGridRenderer' ||
      key === 'itemSectionRenderer' ||
      key === 'args' ||
      key === 'raw_player_response'
    ) {
      stripYouTubeAdFieldsInternal(val, seen, depth + 1);
    }
  }
}

/**
 * Pure helper that strips YouTube pre-roll, mid-roll, companion, and sidebar ad metadata from
 * player responses and `ytInitialData` while leaving `videoDetails`, `streamingData`,
 * `playabilityStatus`, and captions intact.
 */
export function stripYouTubeAdFields<T>(payload: T): T {
  stripYouTubeAdFieldsInternal(payload, new WeakSet<object>(), 0);
  return payload;
}

/**
 * Installs MAIN-world YouTube player & feed ad sanitizer at `document_start` (only runs on youtube.com).
 * Controlled live via `data-webbroom-yt-adskip` on `<html>`.
 */
export function installYouTubeAdDefuser(win: Window = window): void {
  const host = (win.location?.hostname ?? '').toLowerCase();
  if (host !== 'youtube.com' && !host.endsWith('.youtube.com')) return;

  if (installedWindows.has(win)) return;
  installedWindows.add(win);
  const g = win as unknown as Record<string, unknown>;

  const isAdSkipActive = (): boolean => {
    const flag = win.document.documentElement?.getAttribute('data-webbroom-yt-adskip');
    return flag !== '0';
  };

  // 1. Intercept `window.ytInitialPlayerResponse` & `window.ytInitialData` on initial page load
  for (const globalKey of ['ytInitialPlayerResponse', 'ytInitialData'] as const) {
    try {
      let stored = g[globalKey];
      if (stored && typeof stored === 'object' && isAdSkipActive()) {
        stripYouTubeAdFields(stored);
      }
      Object.defineProperty(win, globalKey, {
        configurable: true,
        enumerable: true,
        get() {
          return stored;
        },
        set(val: unknown) {
          if (val && typeof val === 'object' && isAdSkipActive()) {
            stripYouTubeAdFields(val);
          }
          stored = val;
        },
      });
    } catch {
      // Ignore non-configurable property edge cases
    }
  }

  // 2. Intercept `JSON.parse` with a fast string pre-check (catches fetch, XHR, text(), and inline JSON!)
  try {
    const JsonObj = (win as unknown as { JSON?: typeof JSON }).JSON;
    if (JsonObj && typeof JsonObj.parse === 'function') {
      JsonObj.parse = wrapNativeFn(
        JsonObj.parse,
        (target, thisArg, args) => {
          const result = Reflect.apply(target, thisArg ?? JsonObj, args);
          const text = args[0];
          if (
            isAdSkipActive() &&
            typeof text === 'string' &&
            text.length > 64 &&
            FAST_AD_JSON_MARKER.test(text) &&
            result &&
            typeof result === 'object'
          ) {
            stripYouTubeAdFields(result);
          }
          return result;
        },
        win,
      );
    }
  } catch {
    // Ignore read-only JSON.parse
  }

  // 3. Intercept `Response.prototype.json` so `await response.json()` always yields ad-free payloads
  try {
    const RespCtor = (win as unknown as { Response?: typeof Response }).Response;
    if (RespCtor?.prototype?.json) {
      RespCtor.prototype.json = wrapNativeFn(
        RespCtor.prototype.json,
        async (target, thisArg, args) => {
          const data = await Reflect.apply(target, thisArg, args);
          if (isAdSkipActive() && data && typeof data === 'object') {
            const url = (thisArg as Response | undefined)?.url || '';
            if (
              !url ||
              url.includes('/youtubei/v1/player') ||
              url.includes('/youtubei/v1/next') ||
              url.includes('/youtubei/v1/browse') ||
              url.includes('/youtubei/v1/search')
            ) {
              stripYouTubeAdFields(data);
            }
          }
          return data;
        },
        win,
      );
    }
  } catch {
    // Ignore Response.prototype restriction
  }

  // 4. Intercept SPA `/youtubei/v1/player` & `/youtubei/v1/next` fetch responses directly
  try {
    if (typeof win.fetch === 'function') {
      win.fetch = wrapNativeFn(
        win.fetch,
        async (target, thisArg, args) => {
          const response = await Reflect.apply(target, thisArg ?? win, args);
          if (!isAdSkipActive()) return response;

          const input = args[0];
          const rawUrl =
            typeof input === 'string'
              ? input
              : input instanceof URL
                ? input.href
                : typeof Request !== 'undefined' && input instanceof Request
                  ? input.url
                  : '';

          if (!rawUrl.includes('/youtubei/v1/player') && !rawUrl.includes('/youtubei/v1/next')) {
            return response;
          }

          const contentType = response.headers.get('content-type') ?? '';
          if (!contentType.includes('application/json')) {
            return response;
          }

          try {
            const cloned = response.clone();
            const data = (await cloned.json()) as Record<string, unknown>;
            stripYouTubeAdFields(data);
            return new Response(JSON.stringify(data), {
              status: response.status,
              statusText: response.statusText,
              headers: response.headers,
            });
          } catch {
            return response;
          }
        },
        win,
      );
    }
  } catch {
    // Ignore fetch override restrictions
  }
}

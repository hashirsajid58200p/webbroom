import { wrapNativeFn } from './proxyWrapper';
import {
  isKnownClickunderUrl,
  isSameSiteOrigin,
  shouldBlockFormSubmit,
  shouldBlockPopupOpen,
  shouldBlockProgrammaticAnchorClick,
  type LastClickContext,
} from './redirectGuard';

const patchedRealms = new WeakSet<Window>();
export const REDIRECT_BLOCKED_EVENT = 'webbroom:redirect-blocked';

interface PendingAnchorRescue {
  anchor: HTMLAnchorElement;
  intendedHref: string;
  intendedTarget: string;
  hrefAtClick: string;
  timestamp: number;
  hijackBlocked: boolean;
  clickReceived: boolean;
  rescueScheduled: boolean;
}

interface SharedGuardContext {
  getLastClick: () => LastClickContext | null;
  getLastClickTarget: () => Element | null;
  isGuardActive: () => boolean;
  getTrustedSites: () => string[];
  getCurrentUrl: () => string;
  emitBlocked: (targetUrl: string, targetHost: string, reason: string) => void;
}

function isMediaControlTarget(target: Element): boolean {
  if (
    target.tagName === 'VIDEO' ||
    target.tagName === 'AUDIO' ||
    target.tagName === 'CANVAS' ||
    target.closest('video, audio, [role="slider"], input[type="range"]') !== null
  ) {
    return true;
  }
  const mediaAncestor = target.closest(
    '[class*="player"], [class*="timeline"], [class*="progress"], [class*="seek"], [class*="scrubber"], [class*="controls"], [id*="player"]',
  );
  return mediaAncestor !== null && target.closest('a[href]') === null;
}

/**
 * Patches `open`, `Window.prototype.open`, `HTMLAnchorElement.prototype.click`,
 * `HTMLFormElement.prototype.submit`, and `HTMLIFrameElement.prototype.contentWindow/contentDocument`
 * on a window realm (either top/frame window or a freshly spawned `about:blank` child iframe).
 */
function patchWindowRealm(targetWin: Window, shared: SharedGuardContext): void {
  if (patchedRealms.has(targetWin)) return;
  patchedRealms.add(targetWin);

  const guardedOpen = wrapNativeFn(
    targetWin.open,
    (target, thisArg, args) => {
      const [url] = args;
      const urlStr = url ? String(url) : '';
      if (!shared.isGuardActive()) {
        return Reflect.apply(target, thisArg ?? targetWin, args);
      }

      const decision = shouldBlockPopupOpen({
        targetUrl: urlStr,
        currentUrl: shared.getCurrentUrl(),
        now: Date.now(),
        lastClick: shared.getLastClick(),
        trustedSites: shared.getTrustedSites(),
      });

      if (decision.block) {
        shared.emitBlocked(urlStr || 'about:blank', decision.targetHost, decision.reason);
        return null;
      }

      return Reflect.apply(target, thisArg ?? targetWin, args);
    },
    targetWin,
  );

  // 1. Patch both instance `win.open` AND `Window.prototype.open`
  try {
    targetWin.open = guardedOpen;
  } catch {
    // Non-configurable window.open in rare sandboxes
  }
  try {
    const WinCtor = (targetWin as unknown as { Window?: { prototype?: { open?: unknown } } })
      .Window;
    if (WinCtor?.prototype && WinCtor.prototype.open !== guardedOpen) {
      WinCtor.prototype.open = guardedOpen;
    }
  } catch {
    // Ignore prototype restriction
  }

  // 2. Patch `HTMLAnchorElement.prototype.click` for connected & detached synthetic clickunders
  try {
    const AnchorCtor = (
      targetWin as unknown as { HTMLAnchorElement?: typeof HTMLAnchorElement }
    ).HTMLAnchorElement;
    if (AnchorCtor?.prototype?.click) {
      AnchorCtor.prototype.click = wrapNativeFn(
        AnchorCtor.prototype.click,
        (target, thisArg, args) => {
          const anchor = thisArg as HTMLAnchorElement;
          if (anchor && shared.isGuardActive() && anchor.href) {
            const decision = shouldBlockProgrammaticAnchorClick({
              targetUrl: anchor.href,
              targetAttr: anchor.target || '',
              isConnected: anchor.isConnected,
              currentUrl: shared.getCurrentUrl(),
              now: Date.now(),
              lastClick: shared.getLastClick(),
              trustedSites: shared.getTrustedSites(),
            });
            if (decision.block) {
              shared.emitBlocked(anchor.href, decision.targetHost, decision.reason);
              return;
            }
          }
          return Reflect.apply(target, thisArg, args);
        },
        targetWin,
      );
    }
  } catch {
    // Ignore prototype restriction
  }

  // 3. Patch `HTMLFormElement.prototype.submit` for hidden form-submit popunders
  try {
    const FormCtor = (targetWin as unknown as { HTMLFormElement?: typeof HTMLFormElement })
      .HTMLFormElement;
    if (FormCtor?.prototype?.submit) {
      FormCtor.prototype.submit = wrapNativeFn(
        FormCtor.prototype.submit,
        (target, thisArg, args) => {
          const form = thisArg as HTMLFormElement;
          if (form && shared.isGuardActive()) {
            const clickTarget = shared.getLastClickTarget();
            const wasSubmitControlInForm = Boolean(
              clickTarget &&
                form.contains(clickTarget) &&
                clickTarget.closest('button, input[type="submit"], input[type="image"]'),
            );
            const decision = shouldBlockFormSubmit({
              actionUrl: form.getAttribute('action') || form.action || '',
              targetAttr: form.target || '',
              currentUrl: shared.getCurrentUrl(),
              now: Date.now(),
              lastClick: shared.getLastClick(),
              wasSubmitControlInForm,
              trustedSites: shared.getTrustedSites(),
            });
            if (decision.block) {
              shared.emitBlocked(
                form.getAttribute('action') || form.action || 'form',
                decision.targetHost,
                decision.reason,
              );
              return;
            }
          }
          return Reflect.apply(target, thisArg, args);
        },
        targetWin,
      );
    }
  } catch {
    // Ignore prototype restriction
  }

  // 4. Seal fresh blank-iframe escape (`iframe.contentWindow.open` / `iframe.contentDocument.defaultView.open`)
  try {
    const IframeCtor = (
      targetWin as unknown as { HTMLIFrameElement?: typeof HTMLIFrameElement }
    ).HTMLIFrameElement;
    if (IframeCtor?.prototype) {
      const cwDesc = Object.getOwnPropertyDescriptor(IframeCtor.prototype, 'contentWindow');
      if (cwDesc?.get && cwDesc.configurable !== false) {
        const patchedGetCW = wrapNativeFn(
          cwDesc.get,
          (target, thisArg, args) => {
            const childWin = Reflect.apply(target, thisArg, args) as Window | null;
            if (childWin) {
              try {
                // Only accessible for same-origin / about:blank iframes (cross-origin throws SecurityError)
                void childWin.document;
                patchWindowRealm(childWin, shared);
              } catch {
                // Cross-origin iframe; handled by its own allFrames content script
              }
            }
            return childWin;
          },
          targetWin,
        );
        Object.defineProperty(IframeCtor.prototype, 'contentWindow', {
          configurable: true,
          enumerable: cwDesc.enumerable ?? true,
          get: patchedGetCW,
        });
      }

      const cdDesc = Object.getOwnPropertyDescriptor(IframeCtor.prototype, 'contentDocument');
      if (cdDesc?.get && cdDesc.configurable !== false) {
        const patchedGetCD = wrapNativeFn(
          cdDesc.get,
          (target, thisArg, args) => {
            const childDoc = Reflect.apply(target, thisArg, args) as Document | null;
            if (childDoc?.defaultView) {
              try {
                patchWindowRealm(childDoc.defaultView, shared);
              } catch {
                // Ignore restricted frames
              }
            }
            return childDoc;
          },
          targetWin,
        );
        Object.defineProperty(IframeCtor.prototype, 'contentDocument', {
          configurable: true,
          enumerable: cdDesc.enumerable ?? true,
          get: patchedGetCD,
        });
      }
    }
  } catch {
    // Ignore non-configurable iframe descriptors
  }
}

/**
 * Installs MAIN-world protection against clickunder/popunder hijacks:
 * - `window.open` & `Window.prototype.open` popunders & `about:blank` shells
 * - Fresh blank-iframe `contentWindow.open()` & `contentDocument.defaultView.open()` escapes
 * - Connected & detached programmatic `HTMLAnchorElement.prototype.click()`
 * - Untrusted synthetic `MouseEvent('click')` dispatched on external anchors
 * - Hidden `<form target="_blank">.submit()` popunders
 * - Pre-click `href` swap restoration & first-click destination rescue
 */
export function installMainWorldRedirectGuard(win: Window = window): void {
  if (patchedRealms.has(win)) return;

  let lastClick: LastClickContext | null = null;
  let lastClickTargetRef: WeakRef<Element> | null = null;
  let pendingRescue: PendingAnchorRescue | null = null;
  const originalHrefs = new WeakMap<HTMLAnchorElement, string>();

  const getLastClickTarget = (): Element | null => {
    const el = lastClickTargetRef?.deref() ?? null;
    if (el && !el.isConnected) {
      lastClickTargetRef = null;
      return null;
    }
    return el;
  };

  const isGuardActive = (): boolean => {
    const flag = win.document.documentElement?.getAttribute('data-webbroom-antiredirect');
    // Default active until isolated script explicitly disables/pauses it
    return flag !== '0';
  };

  const getTrustedSites = (): string[] => {
    const raw = win.document.documentElement?.getAttribute('data-webbroom-trusted-sites') ?? '';
    return raw ? raw.split(',').filter(Boolean) : [];
  };

  const originalOpen = win.open.bind(win);

  const completeAnchorRescue = (rescue: PendingAnchorRescue) => {
    if (pendingRescue !== rescue) return;
    pendingRescue = null;
    if (
      rescue.anchor.href !== rescue.intendedHref &&
      (isKnownClickunderUrl(rescue.anchor.href) ||
        !isSameSiteOrigin(rescue.anchor.href, rescue.intendedHref))
    ) {
      rescue.anchor.href = rescue.intendedHref;
    }
    if (rescue.intendedTarget === '_blank') {
      originalOpen(rescue.intendedHref, '_blank', 'noopener,noreferrer');
    } else if (win.location.href === rescue.hrefAtClick && rescue.intendedHref !== rescue.hrefAtClick) {
      win.location.assign(rescue.intendedHref);
    }
  };

  // Fallback rescue immune to popunder scripts calling `event.stopImmediatePropagation()` in capture phase!
  const scheduleStuckAnchorRescue = (rescue: PendingAnchorRescue) => {
    if (!rescue.hijackBlocked || !rescue.clickReceived || rescue.rescueScheduled) return;
    rescue.rescueScheduled = true;
    win.setTimeout(() => {
      if (pendingRescue !== rescue) return;
      if (win.location.href !== rescue.hrefAtClick) {
        pendingRescue = null;
        return;
      }
      completeAnchorRescue(rescue);
    }, 60);
  };

  const emitBlocked = (targetUrl: string, targetHost: string, reason: string) => {
    if (pendingRescue && Date.now() - pendingRescue.timestamp <= 1200) {
      pendingRescue.hijackBlocked = true;
      scheduleStuckAnchorRescue(pendingRescue);
    }
    try {
      win.dispatchEvent(
        new CustomEvent(REDIRECT_BLOCKED_EVENT, {
          detail: { targetUrl, targetHost, reason },
        }),
      );
    } catch {
      // Ignore event dispatch errors on restricted frames
    }
  };

  const shared: SharedGuardContext = {
    getLastClick: () => lastClick,
    getLastClickTarget,
    isGuardActive,
    getTrustedSites,
    getCurrentUrl: () => win.location.href,
    emitBlocked,
  };

  // Seal current window + Window.prototype + Anchor/Form + fresh iframe contentWindow/contentDocument
  patchWindowRealm(win, shared);

  const isOverlayElement = (el: Element): boolean => {
    try {
      const style = win.getComputedStyle(el);
      const pos = style.position;
      const z = parseInt(style.zIndex, 10) || 0;
      const op = parseFloat(style.opacity);
      return (
        (pos === 'fixed' || pos === 'absolute') &&
        z >= 900 &&
        (op <= 0.08 ||
          style.backgroundColor === 'rgba(0, 0, 0, 0)' ||
          style.backgroundColor === 'transparent')
      );
    } catch {
      return false;
    }
  };

  const snapshotAnchorHref = (event: Event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const anchor = target.closest('a[href]') as HTMLAnchorElement | null;
    if (!anchor || !anchor.href || !anchor.href.startsWith('http')) return;
    if (!originalHrefs.has(anchor) && !isKnownClickunderUrl(anchor.href)) {
      originalHrefs.set(anchor, anchor.href);
    }
  };

  const recordPointerGesture = (event: Event, allowOverwriteRescue = true) => {
    if (!event.isTrusted) return;
    const target = event.target;
    if (!(target instanceof Element)) return;

    snapshotAnchorHref(event);
    const anchor = target.closest('a[href]') as HTMLAnchorElement | null;
    const wasTransparentOverlay = isOverlayElement(target);
    const isMedia = isMediaControlTarget(target);
    const snappedHref = anchor && !isMedia ? originalHrefs.get(anchor) ?? anchor.href : null;

    lastClickTargetRef = typeof WeakRef === 'function' ? new WeakRef(target) : null;
    lastClick = {
      timestamp: Date.now(),
      wasAnchorClick: Boolean(anchor && anchor.isConnected && !wasTransparentOverlay && !isMedia),
      anchorHref: snappedHref,
      targetTag: isMedia ? 'VIDEO' : target.tagName,
      wasTransparentOverlay,
    };

    if (!allowOverwriteRescue) return;

    if (
      anchor &&
      anchor.isConnected &&
      !wasTransparentOverlay &&
      !isMedia &&
      snappedHref &&
      snappedHref.startsWith('http') &&
      !isKnownClickunderUrl(snappedHref)
    ) {
      // Preserve hijackBlocked flag if pointerdown already blocked a hijack on the same anchor!
      const alreadyBlockedSameAnchor =
        pendingRescue &&
        pendingRescue.anchor === anchor &&
        Date.now() - pendingRescue.timestamp <= 800 &&
        pendingRescue.hijackBlocked;

      pendingRescue = {
        anchor,
        intendedHref: snappedHref,
        intendedTarget: anchor.target || '',
        hrefAtClick: win.location.href,
        timestamp: Date.now(),
        hijackBlocked: Boolean(alreadyBlockedSameAnchor),
        clickReceived: false,
        rescueScheduled: false,
      };
    } else {
      pendingRescue = null;
    }
  };

  // Capture original href on hover/pointerdown/mousedown/mouseup BEFORE clickunder scripts run
  win.addEventListener('pointerenter', snapshotAnchorHref, { capture: true, passive: true });
  win.addEventListener('mouseover', snapshotAnchorHref, { capture: true, passive: true });
  win.addEventListener('pointerdown', (e) => recordPointerGesture(e, true), {
    capture: true,
    passive: true,
  });
  win.addEventListener('mousedown', (e) => recordPointerGesture(e, true), {
    capture: true,
    passive: true,
  });
  win.addEventListener('pointerup', (e) => recordPointerGesture(e, false), {
    capture: true,
    passive: true,
  });
  win.addEventListener('mouseup', (e) => recordPointerGesture(e, false), {
    capture: true,
    passive: true,
  });

  // Capture-phase click guard: restore swapped hrefs, block invisible overlay anchors, block untrusted synthetic clicks
  win.addEventListener(
    'click',
    (event: Event) => {
      if (!isGuardActive()) return;
      const target = event.target;
      if (!(target instanceof Element)) return;

      const anchor = target.closest('a[href]') as HTMLAnchorElement | null;

      // 1. Block untrusted synthetic `dispatchEvent(new MouseEvent('click'))` on external/clickunder anchors
      if (!event.isTrusted && anchor) {
        const decision = shouldBlockProgrammaticAnchorClick({
          targetUrl: anchor.href,
          targetAttr: anchor.target || '_blank',
          isConnected: anchor.isConnected,
          currentUrl: win.location.href,
          now: Date.now(),
          lastClick,
          trustedSites: getTrustedSites(),
        });
        if (decision.block) {
          event.preventDefault();
          event.stopImmediatePropagation();
          emitBlocked(anchor.href, decision.targetHost, decision.reason);
          return;
        }
      }

      if (event.isTrusted) {
        recordPointerGesture(event, true);
        if (pendingRescue) {
          pendingRescue.clickReceived = true;
          scheduleStuckAnchorRescue(pendingRescue);
        }
      }

      if (!anchor) return;

      // 2. Restore `anchor.href` if a clickunder script mutated it right before click
      const originalHref = originalHrefs.get(anchor);
      if (
        originalHref &&
        anchor.href !== originalHref &&
        (isKnownClickunderUrl(anchor.href) || !isSameSiteOrigin(anchor.href, originalHref))
      ) {
        const hijackedUrl = anchor.href;
        anchor.href = originalHref;
        let hijackedHost = 'external site';
        try {
          hijackedHost = new URL(hijackedUrl).hostname.toLowerCase();
        } catch {
          // Ignore malformed hijacked URL
        }
        emitBlocked(hijackedUrl, hijackedHost, 'Blocked link href swap hijack');
      }

      // 3. Block known clickunder URLs or invisible full-screen overlay `<a target="_blank">` traps
      const isInvisibleTrap =
        anchor.target === '_blank' &&
        isOverlayElement(anchor) &&
        (anchor.textContent ?? '').trim().length <= 4;

      if (isInvisibleTrap || isKnownClickunderUrl(anchor.href)) {
        const decision = shouldBlockPopupOpen({
          targetUrl: anchor.href,
          currentUrl: win.location.href,
          now: Date.now(),
          lastClick: {
            timestamp: Date.now(),
            wasAnchorClick: false,
            anchorHref: null,
            targetTag: 'A',
            wasTransparentOverlay: true,
          },
          trustedSites: getTrustedSites(),
        });
        if (decision.block) {
          event.preventDefault();
          event.stopImmediatePropagation();
          emitBlocked(anchor.href, decision.targetHost, decision.reason);
        }
      }
    },
    { capture: true },
  );

  // Bubble-phase First-Click Destination Rescue:
  // If a clickunder script prevented default navigation of a legitimate link AND we blocked its hijack,
  // complete navigation directly to the user's real clicked URL on Click #1!
  win.addEventListener(
    'click',
    (event: Event) => {
      if (!isGuardActive() || !event.isTrusted || !pendingRescue) return;
      const rescue = pendingRescue;
      if (Date.now() - rescue.timestamp > 800) {
        pendingRescue = null;
        return;
      }

      const tryRescue = () => {
        if (pendingRescue !== rescue) return;
        // If a React/SPA router already navigated via history.pushState, do not force a full reload
        if (win.location.href !== rescue.hrefAtClick) {
          pendingRescue = null;
          return;
        }
        if (
          rescue.anchor.href !== rescue.intendedHref &&
          (isKnownClickunderUrl(rescue.anchor.href) ||
            !isSameSiteOrigin(rescue.anchor.href, rescue.intendedHref))
        ) {
          rescue.anchor.href = rescue.intendedHref;
        }

        if (event.defaultPrevented && rescue.hijackBlocked) {
          completeAnchorRescue(rescue);
        }
      };

      tryRescue();
      queueMicrotask(tryRescue);
    },
    { capture: false },
  );
}

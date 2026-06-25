export interface DomObserverOptions {
  doc: Document;
  getRoot?: () => Node | null;
  onScan: () => void;
  spaEvents?: string[];
  onNavigation?: () => void;
}

export interface DomObserverController {
  scheduleScan: () => void;
  disconnect: () => void;
}

/**
 * Fast deterministic 32-bit FNV-1a hash for element signatures (virtualized DOM safe).
 */
export function fastTextHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Injects an idempotent early stylesheet to prevent Flash of Unstyled Slop (FOUS).
 */
export function injectEarlyStyle(
  doc: Document,
  styleId: string,
  cssText: string,
): HTMLStyleElement {
  const existing = doc.getElementById(styleId);
  if (existing && existing.tagName === 'STYLE') {
    if (existing.textContent !== cssText) {
      existing.textContent = cssText;
    }
    return existing as HTMLStyleElement;
  }

  const style = doc.createElement('style');
  style.id = styleId;
  style.setAttribute('data-webbroom-ui', 'style');
  style.textContent = cssText;
  (doc.head ?? doc.documentElement).appendChild(style);
  return style;
}

/**
 * Applies `data-webbroom-*` attributes on `<html>` to drive pre-paint CSS gates.
 */
export function applyRootGates(
  doc: Document,
  gates: Record<string, boolean>,
): void {
  const root = doc.documentElement;
  if (!root) return;
  for (const [attr, enabled] of Object.entries(gates)) {
    if (enabled) {
      root.setAttribute(attr, '1');
    } else {
      root.removeAttribute(attr);
    }
  }
}

/**
 * Hides a container element cleanly without losing its previous inline display value.
 */
export function hideElementCleanly(
  el: HTMLElement,
  reason: string,
  category: string,
): void {
  if (el.dataset.webbroomHidden === reason && el.style.display === 'none') {
    return;
  }
  if (el.dataset.webbroomPrevDisplay === undefined) {
    el.dataset.webbroomPrevDisplay = el.style.getPropertyValue('display');
    el.dataset.webbroomPrevDisplayPriority = el.style.getPropertyPriority('display');
  }
  el.dataset.webbroomHidden = reason;
  el.dataset.webbroomCategory = category;
  el.style.setProperty('display', 'none', 'important');
}

/**
 * Restores an element previously hidden by WebBroom.
 */
export function restoreElement(el: HTMLElement): void {
  if (el.dataset.webbroomHidden === undefined) return;
  const prev = el.dataset.webbroomPrevDisplay ?? '';
  const priority = el.dataset.webbroomPrevDisplayPriority ?? '';
  if (prev) {
    el.style.setProperty('display', prev, priority);
  } else {
    el.style.removeProperty('display');
  }
  delete el.dataset.webbroomHidden;
  delete el.dataset.webbroomCategory;
  delete el.dataset.webbroomPrevDisplay;
  delete el.dataset.webbroomPrevDisplayPriority;
}

function isWebBroomUiNode(node: Node): boolean {
  if (node.nodeType !== 1) return false;
  const el = node as Element;
  return el.hasAttribute('data-webbroom-ui') || el.closest('[data-webbroom-ui]') !== null;
}

function isPureWebBroomMutation(records: MutationRecord[]): boolean {
  for (const record of records) {
    if (record.type === 'childList') {
      for (const n of Array.from(record.addedNodes)) {
        if (!isWebBroomUiNode(n)) return false;
      }
      for (const n of Array.from(record.removedNodes)) {
        if (!isWebBroomUiNode(n)) return false;
      }
    } else if (record.type === 'attributes') {
      if (record.attributeName?.startsWith('data-webbroom')) {
        continue;
      }
      if (!isWebBroomUiNode(record.target)) {
        return false;
      }
    } else {
      return false;
    }
  }
  return true;
}

/**
 * Shared MutationObserver + rAF micro-batching scheduler with SPA navigation listeners.
 */
export function createDomObserver(
  options: DomObserverOptions,
): DomObserverController {
  const { doc, getRoot, onScan, spaEvents = [], onNavigation } = options;
  const win = doc.defaultView;
  let rafId: number | null = null;
  let timerId: ReturnType<typeof setTimeout> | null = null;
  let lastScanAt = 0;
  let lastHref = win?.location?.href ?? '';
  let disconnected = false;
  const MIN_SCAN_INTERVAL_MS = 120;

  const runScan = () => {
    rafId = null;
    timerId = null;
    if (disconnected) return;
    lastScanAt = Date.now();
    if (win?.location?.href && win.location.href !== lastHref) {
      lastHref = win.location.href;
      onNavigation?.();
    }
    onScan();
  };

  const scheduleScan = () => {
    if (disconnected || rafId !== null || timerId !== null) return;
    const elapsed = Date.now() - lastScanAt;
    if (elapsed < MIN_SCAN_INTERVAL_MS) {
      timerId = setTimeout(runScan, MIN_SCAN_INTERVAL_MS - elapsed);
      return;
    }
    if (win && typeof win.requestAnimationFrame === 'function') {
      rafId = win.requestAnimationFrame(runScan);
    } else {
      timerId = setTimeout(runScan, 16);
    }
  };

  const observer = new MutationObserver((records) => {
    if (disconnected) return;
    if (isPureWebBroomMutation(records)) return;
    scheduleScan();
  });

  let observedTarget: Node | null = null;
  const ensureObserving = () => {
    if (disconnected) return;
    const nextTarget = getRoot?.() ?? doc.body ?? doc.documentElement;
    if (!nextTarget || nextTarget === observedTarget) return;
    observer.disconnect();
    observedTarget = nextTarget;
    observer.observe(nextTarget, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class', 'hidden'],
    });
  };
  ensureObserving();

  const handleNav = () => {
    if (win?.location?.href) {
      lastHref = win.location.href;
    }
    ensureObserving();
    onNavigation?.();
    scheduleScan();
  };

  const handleVisibility = () => {
    if (doc.visibilityState === 'visible') {
      ensureObserving();
      scheduleScan();
    }
  };

  win?.addEventListener('popstate', handleNav);
  doc.addEventListener('visibilitychange', handleVisibility);
  for (const eventName of spaEvents) {
    doc.addEventListener(eventName, handleNav);
    win?.addEventListener(eventName, handleNav);
  }

  return {
    scheduleScan,
    disconnect() {
      disconnected = true;
      observer.disconnect();
      observedTarget = null;
      if (rafId !== null && win?.cancelAnimationFrame) {
        win.cancelAnimationFrame(rafId);
      }
      if (timerId !== null) {
        clearTimeout(timerId);
      }
      win?.removeEventListener('popstate', handleNav);
      doc.removeEventListener('visibilitychange', handleVisibility);
      for (const eventName of spaEvents) {
        doc.removeEventListener(eventName, handleNav);
        win?.removeEventListener(eventName, handleNav);
      }
    },
  };
}

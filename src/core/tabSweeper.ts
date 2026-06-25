import { isKnownClickunderUrl, isSiteTrusted } from './redirectGuard';
import { isFilteringPaused, isHostAllowlisted } from './storage';
import type { WebBroomSettings } from './types';

export interface ChildTabEvalInput {
  openerTabId?: number;
  openerUrl?: string;
  url?: string;
  pendingUrl?: string;
  status?: string;
  elapsedMs: number;
  settings: WebBroomSettings;
}

export interface ChildTabSweepDecision {
  close: boolean;
  reason: string;
}

const INTERNAL_SCHEME_PATTERN = /^(?:about:|chrome:|chrome-extension:|moz-extension:|edge:|view-source:)/i;

/**
 * Pure decision function determining whether a newly spawned child tab is a clickunder
 * or an orphaned `about:blank` ghost tab left behind after a DNR main_frame block.
 */
export function evaluateChildTabForSweep(input: ChildTabEvalInput): ChildTabSweepDecision {
  const {
    openerTabId,
    openerUrl = '',
    url = '',
    pendingUrl = '',
    status = '',
    elapsedMs,
    settings,
  } = input;

  // Never touch manually opened tabs (Ctrl+T, '+' button, bookmarks)
  if (typeof openerTabId !== 'number') {
    return { close: false, reason: 'No opener tab' };
  }

  if (isFilteringPaused(settings) || !settings.antiRedirect.enabled) {
    return { close: false, reason: 'Anti-redirect disabled or paused' };
  }

  // Only ever sweep child tabs spawned by an actual http(s) website
  if (!openerUrl || !/^https?:\/\//i.test(openerUrl) || INTERNAL_SCHEME_PATTERN.test(openerUrl)) {
    return { close: false, reason: 'Non-web opener tab' };
  }

  // Respect per-site allowlist & trusted redirect sites on the opener page
  if (
    isSiteTrusted(openerUrl, settings.antiRedirect.trustedSites) ||
    isHostAllowlisted(openerUrl, settings.adBlock.allowlistedSites)
  ) {
    return { close: false, reason: 'Opener site is trusted or allowlisted' };
  }

  const candidateUrl = (pendingUrl || url).trim();

  // 1. Instant kill for known clickunder / rotating betting popunder URLs
  if (candidateUrl && isKnownClickunderUrl(candidateUrl)) {
    return { close: true, reason: 'Blocked clickunder tab' };
  }

  // If navigating to any legitimate http/https or extension page, keep it untouched!
  if (/^(?:https?|chrome-extension|moz-extension):\/\//i.test(candidateUrl)) {
    return { close: false, reason: 'Legitimate navigation' };
  }

  // 2. Orphaned `about:blank` ghost tab (left behind after MV3 DNR cancels a popunder main_frame).
  // CRITICAL: NEVER close a tab while `status === 'loading'` (real sites doing DNS/TLS/302 redirects
  // in Firefox temporarily report `url: 'about:blank'` while `status === 'loading'`).
  // Only sweep when the browser finished loading (`status === 'complete'`) AND it is still dead on `about:blank`.
  const isBlankGhost =
    candidateUrl === '' ||
    candidateUrl === 'about:blank' ||
    candidateUrl.startsWith('chrome-error://');

  if (isBlankGhost && status === 'complete' && !pendingUrl && elapsedMs >= 450) {
    return { close: true, reason: 'Closed orphaned blocked popunder tab' };
  }

  return { close: false, reason: 'Still resolving navigation' };
}

interface TrackedChildTab {
  openerTabId: number;
  openerUrl: string;
  createdAt: number;
  timerId: ReturnType<typeof setTimeout> | null;
}

export interface TabSweeperCallbacks {
  getSettings: () => Promise<WebBroomSettings>;
  onSweptTab: (openerTabId: number, openerUrl: string, reason: string) => Promise<void>;
}

/**
 * Installs background MV3 tab listeners that auto-close clickunder tabs and orphaned
 * `about:blank` tabs left behind by DNR main_frame blocks, then restore focus to the opener tab.
 */
export function installTabSweeper(callbacks: TabSweeperCallbacks): void {
  if (!browser.tabs?.onCreated || !browser.tabs?.onUpdated) return;

  const tracked = new Map<number, TrackedChildTab>();

  const cleanup = (tabId: number) => {
    const entry = tracked.get(tabId);
    if (entry?.timerId) {
      clearTimeout(entry.timerId);
    }
    tracked.delete(tabId);
  };

  const inspectTab = async (
    tabId: number,
    urlHint?: string,
    pendingUrlHint?: string,
    statusHint?: string,
  ) => {
    const entry = tracked.get(tabId);
    if (!entry) return;

    const elapsedMs = Date.now() - entry.createdAt;
    // Stop tracking normal tabs after 4 seconds
    if (elapsedMs > 4000) {
      cleanup(tabId);
      return;
    }

    let url = urlHint ?? '';
    let pendingUrl = pendingUrlHint ?? '';
    let status = statusHint ?? '';

    try {
      const liveTab = await browser.tabs.get(tabId);
      url = liveTab.url ?? url;
      pendingUrl = (liveTab as { pendingUrl?: string }).pendingUrl ?? pendingUrl;
      status = liveTab.status ?? status;
    } catch {
      cleanup(tabId);
      return;
    }

    const settings = await callbacks.getSettings();
    const decision = evaluateChildTabForSweep({
      openerTabId: entry.openerTabId,
      openerUrl: entry.openerUrl,
      url,
      pendingUrl,
      status,
      elapsedMs,
      settings,
    });

    if (decision.close) {
      cleanup(tabId);
      try {
        await browser.tabs.remove(tabId);
      } catch {
        // Tab already closed
      }
      try {
        await browser.tabs.update(entry.openerTabId, { active: true });
      } catch {
        // Opener tab may no longer exist
      }
      await callbacks.onSweptTab(entry.openerTabId, entry.openerUrl, decision.reason);
      return;
    }

    // If the child tab resolved cleanly to a legitimate HTTP(S) page, stop tracking immediately
    const resolved = (pendingUrl || url).trim();
    if (/^https?:\/\//i.test(resolved) && !isKnownClickunderUrl(resolved)) {
      cleanup(tabId);
    }
  };

  browser.tabs.onCreated.addListener((tab) => {
    if (typeof tab.id !== 'number' || typeof tab.openerTabId !== 'number') return;
    const tabId = tab.id;
    const openerTabId = tab.openerTabId;
    const pendingUrl = (tab as { pendingUrl?: string }).pendingUrl ?? '';
    const initialUrl = tab.url ?? '';

    void (async () => {
      let openerUrl = '';
      try {
        const opener = await browser.tabs.get(openerTabId);
        openerUrl = opener.url ?? '';
      } catch {
        // Opener URL unavailable
      }

      if (!openerUrl || !/^https?:\/\//i.test(openerUrl)) {
        return;
      }

      const timerId = setTimeout(() => {
        void inspectTab(tabId);
      }, 500);

      tracked.set(tabId, {
        openerTabId,
        openerUrl,
        createdAt: Date.now(),
        timerId,
      });

      await inspectTab(tabId, initialUrl, pendingUrl, tab.status);
    })();
  });

  browser.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (!tracked.has(tabId)) return;
    const pendingUrl = (tab as { pendingUrl?: string }).pendingUrl ?? '';
    void inspectTab(
      tabId,
      changeInfo.url ?? tab.url,
      pendingUrl,
      changeInfo.status ?? tab.status,
    );
  });

  browser.tabs.onRemoved.addListener((tabId) => {
    cleanup(tabId);
  });
}

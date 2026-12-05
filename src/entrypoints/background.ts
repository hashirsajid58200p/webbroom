import { syncDnrRules } from '@/core/dnrManager';
import {
  createEmptyCounts,
  DEFAULT_SETTINGS,
  DEFAULT_STATS,
  getSettings,
  getStats,
  migrateSettings,
  recordBlockedEvents,
  saveSettings,
  SETTINGS_STORAGE_KEY,
  STATS_STORAGE_KEY,
  sumCounts,
} from '@/core/storage';
import { installTabSweeper } from '@/core/tabSweeper';
import type { RuntimeMessage, SessionTabStatus, WebBroomSettings } from '@/core/types';
import { detectSiteFromUrl, extractCleanHostname } from '@/core/urlCleaner';

const TAB_STATUS_PREFIX = 'webbroom_tab_';

function getSessionStorageArea() {
  return browser.storage.session ?? browser.storage.local;
}

// Serializes read-modify-write storage updates so concurrent main-frame + subframe reports never drop counts
let storageWriteChain: Promise<void> = Promise.resolve();
function enqueueStorageWrite<T>(task: () => Promise<T>): Promise<T> {
  const next = storageWriteChain.then(task, task);
  storageWriteChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function formatBadgeCount(count: number): string {
  if (count <= 0) return '';
  if (count > 999) return '999+';
  return String(count);
}

let actionIconEnsured = false;
async function ensureActionIcon(): Promise<void> {
  if (actionIconEnsured || typeof browser.action?.setIcon !== 'function') return;
  actionIconEnsured = true;
  try {
    await browser.action.setIcon({
      path: {
        16: '/icons/icon-16.png',
        32: '/icons/icon-32.png',
        48: '/icons/icon-48.png',
      },
    });
  } catch {
    actionIconEnsured = false;
  }
}

async function updateTabBadge(tabId: number, total: number): Promise<void> {
  try {
    await ensureActionIcon();
    await browser.action.setBadgeText({
      tabId,
      text: formatBadgeCount(total),
    });
    if (total > 0) {
      await browser.action.setBadgeBackgroundColor({
        tabId,
        color: '#16A34A',
      });
      if (typeof browser.action.setBadgeTextColor === 'function') {
        await browser.action.setBadgeTextColor({
          tabId,
          color: '#FFFFFF',
        });
      }
    }
  } catch {
    // Tab may have closed before badge update completed
  }
}

export default defineBackground(() => {
  let pauseExpiryTimer: ReturnType<typeof setTimeout> | null = null;

  const checkAndRecoverExpiredPause = async (settings?: WebBroomSettings) => {
    try {
      const current = settings ?? (await getSettings());
      const until = current.pause.pausedUntil;
      if (until !== null && until <= Date.now()) {
        const resumed = await saveSettings({
          ...current,
          pause: {
            ...current.pause,
            pausedUntil: null,
          },
        });
        await syncDnrRules(resumed);
        return;
      }
      schedulePauseResume(current);
    } catch {
      // Ignore transient storage errors during wake
    }
  };

  const schedulePauseResume = (settings: WebBroomSettings) => {
    if (pauseExpiryTimer !== null) {
      clearTimeout(pauseExpiryTimer);
      pauseExpiryTimer = null;
    }
    const until = settings.pause.pausedUntil;
    if (until === null || settings.pause.pausedIndefinitely) return;

    const remainingMs = until - Date.now();
    if (remainingMs <= 0) {
      void checkAndRecoverExpiredPause(settings);
      return;
    }

    pauseExpiryTimer = setTimeout(() => {
      pauseExpiryTimer = null;
      void checkAndRecoverExpiredPause();
    }, Math.min(remainingMs + 250, 2_147_483_647));
  };

  const initializeRules = async () => {
    try {
      await ensureActionIcon();
      const settings = await getSettings();
      await syncDnrRules(settings);
      schedulePauseResume(settings);
    } catch (err) {
      console.error('[WebBroom] Failed to sync rules on startup:', err);
    }
  };

  // Sync DNR rules & pause timer whenever the MV3 service worker wakes up
  void initializeRules();

  browser.runtime.onInstalled.addListener(async () => {
    try {
      const settings = await getSettings();
      const saved = await saveSettings(settings ?? DEFAULT_SETTINGS);
      const stats = await getStats();
      await browser.storage.local.set({ [STATS_STORAGE_KEY]: stats ?? DEFAULT_STATS });
      await syncDnrRules(saved);
      schedulePauseResume(saved);
    } catch (err) {
      console.error('[WebBroom] Failed to initialize storage on install:', err);
    }
  });

  if (browser.runtime.onStartup) {
    browser.runtime.onStartup.addListener(() => {
      void initializeRules();
    });
  }

  if (browser.tabs?.onActivated) {
    browser.tabs.onActivated.addListener(() => {
      void checkAndRecoverExpiredPause();
    });
  }

  browser.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    const nextRaw = changes[SETTINGS_STORAGE_KEY]?.newValue;
    if (!nextRaw) return;
    const nextSettings = migrateSettings(nextRaw);
    void syncDnrRules(nextSettings);
    schedulePauseResume(nextSettings);
  });

  // Keep Incognito / Private Window tab statuses strictly in memory (zero disk footprint)
  const incognitoTabStatus = new Map<number, SessionTabStatus>();

  const readTabStatus = async (
    tabId: number,
    isIncognito: boolean,
  ): Promise<SessionTabStatus | undefined> => {
    if (isIncognito || incognitoTabStatus.has(tabId)) {
      return incognitoTabStatus.get(tabId);
    }
    const key = `${TAB_STATUS_PREFIX}${tabId}`;
    const data = await getSessionStorageArea().get(key);
    return data[key] as SessionTabStatus | undefined;
  };

  const writeTabStatus = async (
    tabId: number,
    status: SessionTabStatus,
    isIncognito: boolean,
  ): Promise<void> => {
    if (isIncognito) {
      incognitoTabStatus.set(tabId, status);
      return;
    }
    await getSessionStorageArea().set({ [`${TAB_STATUS_PREFIX}${tabId}`]: status });
  };

  browser.tabs.onRemoved.addListener(async (tabId) => {
    incognitoTabStatus.delete(tabId);
    try {
      await getSessionStorageArea().remove(`${TAB_STATUS_PREFIX}${tabId}`);
    } catch {
      // Ignore cleanup failures
    }
  });

  if (browser.tabs?.onUpdated) {
    browser.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
      if (!changeInfo.url) return;
      const isIncognito = Boolean(tab.incognito);
      void enqueueStorageWrite(async () => {
        const prev = await readTabStatus(tabId, isIncognito);
        if (prev && prev.url === changeInfo.url) return;
        incognitoTabStatus.delete(tabId);
        try {
          await getSessionStorageArea().remove(`${TAB_STATUS_PREFIX}${tabId}`);
        } catch {
          // Ignore cleanup failures
        }
        await updateTabBadge(tabId, 0);
      });
    });
  }

  // Auto-close clickunder tabs and orphaned `about:blank` ghost tabs left after DNR blocks
  installTabSweeper({
    getSettings: () => getSettings(),
    onSweptTab: async (openerTabId, openerUrl) => {
      await enqueueStorageWrite(async () => {
        let isIncognito = incognitoTabStatus.has(openerTabId);
        if (!isIncognito) {
          try {
            const openerTab = await browser.tabs.get(openerTabId);
            isIncognito = Boolean(openerTab.incognito);
          } catch {
            // Opener tab may already be closed
          }
        }
        const prevStatus = await readTabStatus(openerTabId, isIncognito);
        const counts = prevStatus?.counts
          ? { ...createEmptyCounts(), ...prevStatus.counts }
          : createEmptyCounts();
        counts.redirects += 1;

        const total = sumCounts(counts);
        const status: SessionTabStatus = {
          site: prevStatus?.site ?? detectSiteFromUrl(openerUrl),
          hostname: prevStatus?.hostname || extractCleanHostname(openerUrl),
          siteName: prevStatus?.siteName,
          url: prevStatus?.url || openerUrl,
          counts,
          total,
          updatedAt: Date.now(),
        };
        await writeTabStatus(openerTabId, status, isIncognito);
        await updateTabBadge(openerTabId, total);
        if (!isIncognito) {
          await recordBlockedEvents({ redirects: 1 });
        }
      });
    },
  });

  browser.runtime.onMessage.addListener((rawMessage: unknown, sender, sendResponse) => {
    const message = rawMessage as RuntimeMessage | undefined;
    if (!message || typeof message !== 'object' || typeof message.type !== 'string') {
      return false;
    }

    (async () => {
      try {
        const isIncognito = Boolean(sender.tab?.incognito);
        switch (message.type) {
          case 'REPORT_TAB_STATUS': {
            const tabId = sender.tab?.id;
            const total = await enqueueStorageWrite(async () => {
              const reportedTotal = sumCounts(message.counts);

              if (typeof tabId === 'number') {
                const prevStatus = await readTabStatus(tabId, isIncognito);
                const sameUrl = Boolean(prevStatus && prevStatus.url === message.url);
                const preservedRedirects = sameUrl
                  ? Math.max(prevStatus!.counts.redirects ?? 0, message.counts.redirects ?? 0)
                  : message.counts.redirects ?? 0;
                const preservedAds = sameUrl
                  ? Math.max(prevStatus!.counts.ads ?? 0, message.counts.ads ?? 0)
                  : message.counts.ads ?? 0;

                const mergedCounts = {
                  ...message.counts,
                  ads: preservedAds,
                  redirects: preservedRedirects,
                };
                const mergedTotal = sumCounts(mergedCounts);

                const status: SessionTabStatus = {
                  site: message.site,
                  hostname: message.hostname ?? extractCleanHostname(message.url),
                  siteName:
                    message.siteName ||
                    (prevStatus?.url === message.url ? prevStatus.siteName : undefined),
                  url: message.url,
                  counts: mergedCounts,
                  total: mergedTotal,
                  updatedAt: Date.now(),
                };
                await writeTabStatus(tabId, status, isIncognito);
                await updateTabBadge(tabId, mergedTotal);
              }

              if (message.delta && !isIncognito) {
                await recordBlockedEvents(message.delta);
              }
              return reportedTotal;
            });
            sendResponse({ ok: true, total });
            return;
          }

          case 'REPORT_SUBFRAME_BLOCKED': {
            const tabId = sender.tab?.id;
            await enqueueStorageWrite(async () => {
              if (typeof tabId === 'number') {
                const prevStatus = await readTabStatus(tabId, isIncognito);
                const counts = prevStatus?.counts
                  ? { ...createEmptyCounts(), ...prevStatus.counts }
                  : createEmptyCounts();
                for (const [cat, inc] of Object.entries(message.delta)) {
                  if (typeof inc === 'number' && inc > 0 && cat in counts) {
                    counts[cat as keyof typeof counts] += Math.floor(inc);
                  }
                }
                const total = sumCounts(counts);
                const tabUrl = sender.tab?.url ?? prevStatus?.url ?? '';
                const status: SessionTabStatus = {
                  site: prevStatus?.site ?? detectSiteFromUrl(tabUrl),
                  hostname: prevStatus?.hostname || extractCleanHostname(tabUrl),
                  siteName: prevStatus?.siteName,
                  url: tabUrl,
                  counts,
                  total,
                  updatedAt: Date.now(),
                };
                await writeTabStatus(tabId, status, isIncognito);
                await updateTabBadge(tabId, total);
              }
              if (!isIncognito) {
                await recordBlockedEvents(message.delta);
              }
            });
            sendResponse({ ok: true });
            return;
          }

          case 'REPORT_REDIRECT_BLOCKED': {
            const tabId = sender.tab?.id;
            await enqueueStorageWrite(async () => {
              if (typeof tabId === 'number') {
                const prevStatus = await readTabStatus(tabId, isIncognito);
                const counts = prevStatus?.counts
                  ? { ...createEmptyCounts(), ...prevStatus.counts }
                  : createEmptyCounts();
                counts.redirects += 1;

                const total = sumCounts(counts);
                const status: SessionTabStatus = {
                  site: prevStatus?.site ?? detectSiteFromUrl(message.url),
                  hostname: prevStatus?.hostname || extractCleanHostname(message.url),
                  siteName: prevStatus?.siteName,
                  url: message.url,
                  counts,
                  total,
                  updatedAt: Date.now(),
                };
                await writeTabStatus(tabId, status, isIncognito);
                await updateTabBadge(tabId, total);
              }
              if (!isIncognito) {
                await recordBlockedEvents({ redirects: 1 });
              }
            });
            sendResponse({ ok: true });
            return;
          }

          case 'OPEN_ALLOWED_URL': {
            const rawUrl = typeof message.url === 'string' ? message.url.trim() : '';
            if (/^https?:\/\//i.test(rawUrl) && browser.tabs?.create) {
              await browser.tabs.create({
                url: rawUrl,
                active: true,
                ...(typeof sender.tab?.windowId === 'number'
                  ? { windowId: sender.tab.windowId }
                  : {}),
              });
              sendResponse({ ok: true });
            } else {
              sendResponse({ ok: false, error: 'Invalid URL' });
            }
            return;
          }

          case 'GET_TAB_STATUS': {
            const status = (await readTabStatus(message.tabId, false)) ?? null;
            sendResponse({ ok: true, status });
            return;
          }

          case 'GET_SETTINGS': {
            const settings = await getSettings();
            sendResponse({ ok: true, settings });
            return;
          }

          case 'GET_STATS': {
            const stats = await getStats();
            sendResponse({ ok: true, stats });
            return;
          }

          case 'RESET_STATS': {
            await browser.storage.local.set({
              [STATS_STORAGE_KEY]: structuredClone(DEFAULT_STATS),
            });
            sendResponse({ ok: true });
            return;
          }

          default: {
            sendResponse({ ok: false, error: 'Unknown message type' });
          }
        }
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : 'Background error',
        });
      }
    })();

    return true;
  });
});

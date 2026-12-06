import { describe, expect, it } from 'vitest';
import {
  addBlockedChannel,
  addBlockedDomain,
  addToAllowlist,
  CURRENT_SCHEMA_VERSION,
  DEFAULT_SETTINGS,
  exportSettingsJson,
  getLast7DaysCounts,
  getSettings,
  importSettingsJson,
  isFilteringPaused,
  isHostAllowlisted,
  type KeyValueStorage,
  migrateSettings,
  recordBlockedEvents,
  saveSettings,
  setHostProtectionEnabled,
} from '@/core/storage';
import {
  detectSiteFromUrl,
  extractCleanHostname,
  getShortsRedirectUrl,
  stripTrackingParams,
} from '@/core/urlCleaner';

function createMemoryStorage(): KeyValueStorage {
  const store = new Map<string, unknown>();
  return {
    async get(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      const out: Record<string, unknown> = {};
      for (const k of list) {
        if (store.has(k)) {
          out[k] = store.get(k);
        }
      }
      return out;
    },
    async set(items) {
      for (const [k, v] of Object.entries(items)) {
        store.set(k, structuredClone(v));
      }
    },
  };
}

describe('storage & migrations', () => {
  it('returns default settings when storage is empty', async () => {
    const mem = createMemoryStorage();
    const settings = await getSettings(mem);
    expect(settings).toEqual(DEFAULT_SETTINGS);
    expect(settings.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
  });

  it('migrates legacy v1 settings payload cleanly', () => {
    const legacy = {
      schemaVersion: 1,
      actionMode: 'badge',
      sensitivity: 'strict',
      youtube: {
        hideShorts: false,
        hideWatched: false,
        watchedThresholdPercent: 250, // clamped to 100
        blockedChannels: ['SpamTV', 'SpamTV', '  '],
      },
      allowlist: {
        authors: ['alice', 'alice'],
      },
    };

    const migrated = migrateSettings(legacy);
    expect(migrated.schemaVersion).toBe(4);
    expect(migrated.aiSlop.enabled).toBe(false);
    expect(migrated.aiSlop.mode).toBe('badge');
    expect(migrated.aiSlop.sensitivity).toBe('strict');
    expect(migrated.slopActionMode).toBe('badge');
    expect(migrated.sensitivity).toBe('strict');
    expect(migrated.sites.youtube.hideShorts).toBe(false);
    expect(migrated.sites.youtube.hideWatchedHome).toBe(false);
    expect(migrated.sites.youtube.hideWatchedSearch).toBe(false);
    expect(migrated.sites.youtube.watchedThresholdPercent).toBe(100);
    expect(migrated.sites.youtube.blockedChannels).toEqual(['SpamTV']);
    expect(migrated.allowlist.authors).toEqual(['alice']);
    // Untouched fields keep defaults
    expect(migrated.sites.google.hideAiOverview).toBe(true);
    expect(migrated.adBlock.enabled).toBe(true);
    expect(migrated.adBlock.cosmeticFiltering).toBe(true);
    expect(migrated.antiRedirect.enabled).toBe(true);
    expect(migrated.sites.instagram.hideReels).toBe(true);
    expect(migrated.sites.facebook.hideReels).toBe(true);
    expect(migrated.sites.linkedin.hidePromoted).toBe(true);
    expect(migrated.sites.tiktok.hideSponsored).toBe(true);
    expect(migrated.sites.threads.hideSponsored).toBe(true);
    expect(migrated.sites.twitch.hidePromoted).toBe(true);
    expect(migrated.sites.pinterest.hidePromoted).toBe(true);
  });

  it('toggles per-host protection cleanly in allowlist and trusted sites', () => {
    const disabled = setHostProtectionEnabled(DEFAULT_SETTINGS, 'www.streamportal.example', false);
    expect(isHostAllowlisted('https://streamportal.example/watch/1', disabled.adBlock.allowlistedSites)).toBe(true);
    expect(disabled.antiRedirect.trustedSites).toContain('streamportal.example');

    const reenabled = setHostProtectionEnabled(disabled, 'streamportal.example', true);
    expect(isHostAllowlisted('https://streamportal.example/watch/1', reenabled.adBlock.allowlistedSites)).toBe(false);
    expect(reenabled.antiRedirect.trustedSites).not.toContain('streamportal.example');
  });

  it('evaluates pause states accurately', () => {
    const now = 1_700_000_000_000;
    expect(isFilteringPaused(DEFAULT_SETTINGS, now)).toBe(false);
    expect(
      isFilteringPaused({ ...DEFAULT_SETTINGS, globalEnabled: false }, now),
    ).toBe(true);
    expect(
      isFilteringPaused(
        { ...DEFAULT_SETTINGS, pause: { pausedUntil: null, pausedIndefinitely: true } },
        now,
      ),
    ).toBe(true);
    expect(
      isFilteringPaused(
        { ...DEFAULT_SETTINGS, pause: { pausedUntil: now + 60_000, pausedIndefinitely: false } },
        now,
      ),
    ).toBe(true);
    expect(
      isFilteringPaused(
        { ...DEFAULT_SETTINGS, pause: { pausedUntil: now - 1000, pausedIndefinitely: false } },
        now,
      ),
    ).toBe(false);
  });

  it('persists allowlist, blocked domains, and blocked channels idempotently', async () => {
    const mem = createMemoryStorage();
    await saveSettings(DEFAULT_SETTINGS, mem);

    await addToAllowlist('authors', 'u/RealHuman', mem);
    await addToAllowlist('authors', 'u/realhuman', mem);
    await addBlockedDomain('www.junk-seo.example', mem);
    await addBlockedDomain('www.junk-seo.example', mem);
    await addBlockedChannel('Clickbait Daily', mem);
    await addBlockedChannel('clickbait daily', mem);

    const updated = await getSettings(mem);
    expect(updated.allowlist.authors).toEqual(['u/realhuman']);
    expect(updated.sites.google.blockedDomains).toEqual(['*://*.junk-seo.example/*']);
    expect(updated.sites.youtube.blockedChannels).toEqual(['Clickbait Daily']);
  });

  it('exports and imports JSON settings safely', () => {
    const customized = {
      ...DEFAULT_SETTINGS,
      aiSlop: {
        enabled: true,
        sensitivity: 'light' as const,
        mode: 'hide' as const,
      },
      sensitivity: 'light' as const,
      slopActionMode: 'hide' as const,
    };
    const json = exportSettingsJson(customized);
    const reimported = importSettingsJson(json);
    expect(reimported).toEqual(customized);
    expect(() => importSettingsJson('not json')).toThrow('Invalid JSON format');
  });

  it('aggregates totals and last-7-days stats while pruning old daily entries', async () => {
    const mem = createMemoryStorage();
    const day0 = new Date('2026-06-01T12:00:00Z');
    const day40 = new Date('2026-07-11T12:00:00Z');

    await recordBlockedEvents({ shorts: 4, aiSlop: 2 }, mem, day0);
    const stats = await recordBlockedEvents({ shorts: 3, aiOverview: 1 }, mem, day40);

    expect(stats.totals.shorts).toBe(7);
    expect(stats.totals.aiSlop).toBe(2);
    expect(stats.totals.aiOverview).toBe(1);
    expect(stats.daily['2026-06-01']).toBeUndefined();

    const last7 = getLast7DaysCounts(stats, day40);
    expect(last7.shorts).toBe(3);
    expect(last7.aiOverview).toBe(1);
    expect(last7.aiSlop).toBe(0);
  });
});

describe('urlCleaner', () => {
  it('redirects YouTube Shorts URLs to standard watch URLs', () => {
    expect(getShortsRedirectUrl('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    );
    expect(
      getShortsRedirectUrl('https://m.youtube.com/shorts/abc123XYZ_9?t=15'),
    ).toBe('https://m.youtube.com/watch?v=abc123XYZ_9&t=15');
    expect(getShortsRedirectUrl('https://www.youtube.com/watch?v=abc123XYZ_9')).toBeNull();
  });

  it('strips tracking parameters without removing functional query params', () => {
    const cleaned = stripTrackingParams(
      'https://www.youtube.com/watch?v=abc123&t=42&si=trackme&utm_source=x',
    );
    expect(cleaned).toBe('https://www.youtube.com/watch?v=abc123&t=42');
  });

  it('detects all 17 supported sites and extracts clean hostnames', () => {
    expect(detectSiteFromUrl('https://www.youtube.com/results?search_query=rust')).toBe('youtube');
    expect(detectSiteFromUrl('https://www.google.com.pk/search?q=wxt')).toBe('google');
    expect(detectSiteFromUrl('https://old.reddit.com/r/programming')).toBe('reddit');
    expect(detectSiteFromUrl('https://x.com/home')).toBe('x');
    expect(detectSiteFromUrl('https://twitter.com/explore')).toBe('x');
    expect(detectSiteFromUrl('https://www.instagram.com/reels/')).toBe('instagram');
    expect(detectSiteFromUrl('https://www.facebook.com/')).toBe('facebook');
    expect(detectSiteFromUrl('https://www.linkedin.com/feed/')).toBe('linkedin');
    expect(detectSiteFromUrl('https://www.tiktok.com/foryou')).toBe('tiktok');
    expect(detectSiteFromUrl('https://www.threads.net/')).toBe('threads');
    expect(detectSiteFromUrl('https://www.threads.com/')).toBe('threads');
    expect(detectSiteFromUrl('https://www.twitch.tv/directory')).toBe('twitch');
    expect(detectSiteFromUrl('https://www.pinterest.com/')).toBe('pinterest');
    expect(detectSiteFromUrl('https://bsky.app/')).toBe('bluesky');
    expect(detectSiteFromUrl('https://www.quora.com/')).toBe('quora');
    expect(detectSiteFromUrl('https://www.bing.com/search?q=test')).toBe('bing');
    expect(detectSiteFromUrl('https://duckduckgo.com/?q=test')).toBe('duckduckgo');
    expect(detectSiteFromUrl('https://medium.com/')).toBe('medium');
    expect(detectSiteFromUrl('https://www.tumblr.com/dashboard')).toBe('tumblr');
    expect(detectSiteFromUrl('https://streamportal.example/watch/123')).toBeNull();
    expect(extractCleanHostname('https://www.streamportal.example/watch/123')).toBe('streamportal.example');
    expect(extractCleanHostname('about:newtab')).toBe('');
  });
});

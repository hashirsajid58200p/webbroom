import { domainToMatchPattern } from './domainFilter';
import type {
  CategoryCounts,
  WebBroomSettings,
  SensitivityLevel,
  SlopActionMode,
  StatCategory,
  StatsRecord,
} from './types';

export const SETTINGS_STORAGE_KEY = 'webbroom_settings';
export const STATS_STORAGE_KEY = 'webbroom_stats';
export const CURRENT_SCHEMA_VERSION = 4;

export const ALL_STAT_CATEGORIES: readonly StatCategory[] = [
  'shorts',
  'watched',
  'aiOverview',
  'aiSlop',
  'ads',
  'domains',
  'redirects',
];

export interface KeyValueStorage {
  get(keys: string | string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

export function createEmptyCounts(): CategoryCounts {
  return {
    shorts: 0,
    watched: 0,
    aiOverview: 0,
    aiSlop: 0,
    ads: 0,
    domains: 0,
    redirects: 0,
  };
}

export function sumCounts(counts: CategoryCounts): number {
  let total = 0;
  for (const cat of ALL_STAT_CATEGORIES) {
    total += counts[cat] ?? 0;
  }
  return total;
}

export const DEFAULT_SETTINGS: WebBroomSettings = {
  schemaVersion: CURRENT_SCHEMA_VERSION,
  globalEnabled: true,
  pause: {
    pausedUntil: null,
    pausedIndefinitely: false,
  },
  aiSlop: {
    enabled: false,
    mode: 'collapse',
    sensitivity: 'balanced',
  },
  slopActionMode: 'collapse',
  sensitivity: 'balanced',
  stripTrackingParams: false,
  allowlist: {
    authors: [],
    channels: [],
    domains: [],
  },
  adBlock: {
    enabled: true,
    blockAdsTrackers: true,
    blockPopunderNetworks: true,
    blockAnnoyances: true,
    cosmeticFiltering: true,
    antiAdblockBypass: true,
    youtubeAdSkip: true,
    allowlistedSites: [],
  },
  antiRedirect: {
    enabled: true,
    blockPopunders: true,
    neutralizeOverlays: true,
    unwrapRedirectLinks: true,
    trustedSites: [],
    allSitesEnabled: true,
  },
  sites: {
    youtube: {
      enabled: true,
      hideShorts: true,
      redirectShorts: true,
      hideWatchedHome: true,
      hideWatchedSearch: true,
      hideWatchedSubscriptions: false,
      watchedThresholdPercent: 80,
      hideMixes: true,
      hidePlayables: true,
      hideBreakingNews: false,
      filterClickbaitTitles: true,
      blockedChannels: [],
      blockedKeywords: [],
    },
    google: {
      enabled: true,
      hideAiOverview: true,
      hidePeopleAlsoAsk: false,
      hideDiscussions: false,
      hideShortVideos: true,
      hideSponsored: true,
      useStarterSpamList: true,
      showInlineBlockButton: true,
      blockedDomains: [],
    },
    reddit: {
      enabled: true,
      hidePromoted: true,
      filterAiSlopPosts: true,
      filterAiSlopComments: true,
      collapseLowSignalComments: true,
    },
    x: {
      enabled: true,
      hidePromoted: true,
      filterAiSlopTweets: true,
      filterEngagementBait: true,
      filterAiReplies: true,
      hideWhoToFollow: true,
      hideWhatsHappening: true,
    },
    instagram: {
      enabled: true,
      hideReels: true,
      redirectReels: true,
      hideSponsored: true,
      hideSuggested: false,
    },
    facebook: {
      enabled: true,
      hideReels: true,
      hideSponsored: true,
      hideStories: false,
      hidePeopleYouMayKnow: true,
    },
    linkedin: {
      enabled: true,
      hidePromoted: true,
      hideSuggested: true,
      hideSidebarClutter: true,
      filterAiSlopPosts: true,
    },
    tiktok: {
      enabled: true,
      hideSponsored: true,
      hideLiveCards: true,
      hidePromoNags: true,
    },
    threads: {
      enabled: true,
      hideSponsored: true,
      hideSuggested: false,
      filterAiSlopPosts: true,
    },
    twitch: {
      enabled: true,
      hidePromoted: true,
      hideAdBanners: true,
      hideSidebarClutter: false,
    },
    pinterest: {
      enabled: true,
      hidePromoted: true,
      hideShoppingClutter: true,
      filterAiSlopPins: true,
    },
    bluesky: {
      enabled: true,
      hideSuggested: true,
      hidePromos: true,
      filterAiSlopPosts: true,
    },
    quora: {
      enabled: true,
      hideSponsored: true,
      hideRelatedClutter: true,
      hideLoginNags: true,
      filterAiSlopAnswers: true,
    },
    bing: {
      enabled: true,
      hideCopilotAi: true,
      hideSponsored: true,
      hideClutterModules: true,
    },
    duckduckgo: {
      enabled: true,
      hideAiAssist: true,
      hideSponsored: true,
    },
    medium: {
      enabled: true,
      hideMembershipNags: true,
      hideSidebarClutter: true,
      filterAiSlopPosts: true,
    },
    tumblr: {
      enabled: true,
      hideSponsored: true,
      hideSidebarClutter: true,
      filterAiSlopPosts: true,
    },
  },
};

export const DEFAULT_STATS: StatsRecord = {
  totals: createEmptyCounts(),
  daily: {},
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeStringArray(value: unknown, lowercase = false): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(
      value
        .filter((item): item is string => typeof item === 'string')
        .map((item) => {
          const t = item.trim();
          return lowercase ? t.toLowerCase() : t;
        })
        .filter((item) => item.length > 0),
    ),
  );
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function asNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function asSlopMode(value: unknown): SlopActionMode {
  if (value === 'collapse' || value === 'hide' || value === 'badge') {
    return value;
  }
  return DEFAULT_SETTINGS.aiSlop.mode;
}

function asSensitivity(value: unknown): SensitivityLevel {
  if (value === 'light' || value === 'balanced' || value === 'strict') {
    return value;
  }
  return DEFAULT_SETTINGS.aiSlop.sensitivity;
}

export function normalizeHostname(hostOrUrl: string): string {
  const trimmed = hostOrUrl.trim().toLowerCase();
  if (!trimmed) return '';
  let host = '';
  if (trimmed.includes('://')) {
    try {
      host = new URL(trimmed).hostname.toLowerCase().replace(/^www\./, '');
    } catch {
      return '';
    }
  } else {
    host = (trimmed.replace(/^www\./, '').split('/')[0] ?? '').replace(/:\d+$/, '');
  }
  if (!host || /\s/.test(host) || !/^[a-z0-9.-]+$/.test(host)) {
    return '';
  }
  return host.replace(/^\.+|\.+$/g, '');
}

export function isHostAllowlisted(
  hostOrUrl: string,
  allowlistedSites: readonly string[],
): boolean {
  const host = normalizeHostname(hostOrUrl);
  if (!host) return false;
  return allowlistedSites.some((entry) => {
    const clean = normalizeHostname(entry);
    return clean.length > 0 && (host === clean || host.endsWith(`.${clean}`));
  });
}

/**
 * Migrates any legacy v0/v1/v2/v3 or partial settings payload into a validated v4 WebBroomSettings object.
 */
export function migrateSettings(raw: unknown): WebBroomSettings {
  if (!isRecord(raw)) {
    return structuredClone(DEFAULT_SETTINGS);
  }

  const rawPause = isRecord(raw.pause) ? raw.pause : {};
  const rawAllowlist = isRecord(raw.allowlist) ? raw.allowlist : {};
  const rawAiSlop = isRecord(raw.aiSlop) ? raw.aiSlop : {};
  const rawAdBlock = isRecord(raw.adBlock) ? raw.adBlock : {};
  const rawAntiRedirect = isRecord(raw.antiRedirect) ? raw.antiRedirect : {};
  const rawSites = isRecord(raw.sites) ? raw.sites : {};

  // Support v1 flat site keys if migrating from an older prototype
  const rawYt = isRecord(rawSites.youtube)
    ? rawSites.youtube
    : isRecord(raw.youtube)
      ? raw.youtube
      : {};
  const rawGoogle = isRecord(rawSites.google)
    ? rawSites.google
    : isRecord(raw.google)
      ? raw.google
      : {};
  const rawReddit = isRecord(rawSites.reddit)
    ? rawSites.reddit
    : isRecord(raw.reddit)
      ? raw.reddit
      : {};
  const rawX = isRecord(rawSites.x)
    ? rawSites.x
    : isRecord(raw.x)
      ? raw.x
      : {};
  const rawInstagram = isRecord(rawSites.instagram) ? rawSites.instagram : {};
  const rawFacebook = isRecord(rawSites.facebook) ? rawSites.facebook : {};
  const rawLinkedIn = isRecord(rawSites.linkedin) ? rawSites.linkedin : {};
  const rawTikTok = isRecord(rawSites.tiktok) ? rawSites.tiktok : {};
  const rawThreads = isRecord(rawSites.threads) ? rawSites.threads : {};
  const rawTwitch = isRecord(rawSites.twitch) ? rawSites.twitch : {};
  const rawPinterest = isRecord(rawSites.pinterest) ? rawSites.pinterest : {};
  const rawBluesky = isRecord(rawSites.bluesky) ? rawSites.bluesky : {};
  const rawQuora = isRecord(rawSites.quora) ? rawSites.quora : {};
  const rawBing = isRecord(rawSites.bing) ? rawSites.bing : {};
  const rawDuckDuckGo = isRecord(rawSites.duckduckgo) ? rawSites.duckduckgo : {};
  const rawMedium = isRecord(rawSites.medium) ? rawSites.medium : {};
  const rawTumblr = isRecord(rawSites.tumblr) ? rawSites.tumblr : {};

  const slopActionMode = asSlopMode(rawAiSlop.mode ?? raw.slopActionMode ?? raw.actionMode);
  const sensitivity = asSensitivity(rawAiSlop.sensitivity ?? raw.sensitivity);
  const aiSlopEnabled = asBoolean(rawAiSlop.enabled, DEFAULT_SETTINGS.aiSlop.enabled);

  const legacyHideWatched =
    typeof rawYt.hideWatched === 'boolean' ? rawYt.hideWatched : undefined;

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    globalEnabled: asBoolean(raw.globalEnabled, DEFAULT_SETTINGS.globalEnabled),
    pause: {
      pausedUntil:
        typeof rawPause.pausedUntil === 'number' && Number.isFinite(rawPause.pausedUntil)
          ? rawPause.pausedUntil
          : null,
      pausedIndefinitely: asBoolean(rawPause.pausedIndefinitely, false),
    },
    aiSlop: {
      enabled: aiSlopEnabled,
      mode: slopActionMode,
      sensitivity,
    },
    slopActionMode,
    sensitivity,
    stripTrackingParams: asBoolean(
      raw.stripTrackingParams,
      DEFAULT_SETTINGS.stripTrackingParams,
    ),
    allowlist: {
      authors: normalizeStringArray(rawAllowlist.authors, true),
      channels: normalizeStringArray(rawAllowlist.channels, true),
      domains: normalizeStringArray(rawAllowlist.domains, true),
    },
    adBlock: {
      enabled: asBoolean(rawAdBlock.enabled, DEFAULT_SETTINGS.adBlock.enabled),
      blockAdsTrackers: asBoolean(
        rawAdBlock.blockAdsTrackers,
        DEFAULT_SETTINGS.adBlock.blockAdsTrackers,
      ),
      blockPopunderNetworks: asBoolean(
        rawAdBlock.blockPopunderNetworks,
        DEFAULT_SETTINGS.adBlock.blockPopunderNetworks,
      ),
      blockAnnoyances: asBoolean(
        rawAdBlock.blockAnnoyances,
        DEFAULT_SETTINGS.adBlock.blockAnnoyances,
      ),
      cosmeticFiltering: asBoolean(
        rawAdBlock.cosmeticFiltering,
        DEFAULT_SETTINGS.adBlock.cosmeticFiltering,
      ),
      antiAdblockBypass: asBoolean(
        rawAdBlock.antiAdblockBypass,
        DEFAULT_SETTINGS.adBlock.antiAdblockBypass,
      ),
      youtubeAdSkip: asBoolean(
        rawAdBlock.youtubeAdSkip,
        DEFAULT_SETTINGS.adBlock.youtubeAdSkip,
      ),
      allowlistedSites: normalizeStringArray(rawAdBlock.allowlistedSites, true),
    },
    antiRedirect: {
      enabled: asBoolean(rawAntiRedirect.enabled, DEFAULT_SETTINGS.antiRedirect.enabled),
      blockPopunders: asBoolean(
        rawAntiRedirect.blockPopunders,
        DEFAULT_SETTINGS.antiRedirect.blockPopunders,
      ),
      neutralizeOverlays: asBoolean(
        rawAntiRedirect.neutralizeOverlays,
        DEFAULT_SETTINGS.antiRedirect.neutralizeOverlays,
      ),
      unwrapRedirectLinks: asBoolean(
        rawAntiRedirect.unwrapRedirectLinks,
        DEFAULT_SETTINGS.antiRedirect.unwrapRedirectLinks,
      ),
      trustedSites: normalizeStringArray(rawAntiRedirect.trustedSites, true),
      allSitesEnabled: asBoolean(
        rawAntiRedirect.allSitesEnabled,
        DEFAULT_SETTINGS.antiRedirect.allSitesEnabled,
      ),
    },
    sites: {
      youtube: {
        enabled: asBoolean(rawYt.enabled, DEFAULT_SETTINGS.sites.youtube.enabled),
        hideShorts: asBoolean(rawYt.hideShorts, DEFAULT_SETTINGS.sites.youtube.hideShorts),
        redirectShorts: asBoolean(
          rawYt.redirectShorts,
          DEFAULT_SETTINGS.sites.youtube.redirectShorts,
        ),
        hideWatchedHome: asBoolean(
          rawYt.hideWatchedHome ?? legacyHideWatched,
          DEFAULT_SETTINGS.sites.youtube.hideWatchedHome,
        ),
        hideWatchedSearch: asBoolean(
          rawYt.hideWatchedSearch ?? legacyHideWatched,
          DEFAULT_SETTINGS.sites.youtube.hideWatchedSearch,
        ),
        hideWatchedSubscriptions: asBoolean(
          rawYt.hideWatchedSubscriptions,
          DEFAULT_SETTINGS.sites.youtube.hideWatchedSubscriptions,
        ),
        watchedThresholdPercent: asNumber(
          rawYt.watchedThresholdPercent,
          DEFAULT_SETTINGS.sites.youtube.watchedThresholdPercent,
          50,
          100,
        ),
        hideMixes: asBoolean(rawYt.hideMixes, DEFAULT_SETTINGS.sites.youtube.hideMixes),
        hidePlayables: asBoolean(
          rawYt.hidePlayables,
          DEFAULT_SETTINGS.sites.youtube.hidePlayables,
        ),
        hideBreakingNews: asBoolean(
          rawYt.hideBreakingNews,
          DEFAULT_SETTINGS.sites.youtube.hideBreakingNews,
        ),
        filterClickbaitTitles: asBoolean(
          rawYt.filterClickbaitTitles,
          DEFAULT_SETTINGS.sites.youtube.filterClickbaitTitles,
        ),
        blockedChannels: normalizeStringArray(rawYt.blockedChannels),
        blockedKeywords: normalizeStringArray(rawYt.blockedKeywords),
      },
      google: {
        enabled: asBoolean(rawGoogle.enabled, DEFAULT_SETTINGS.sites.google.enabled),
        hideAiOverview: asBoolean(
          rawGoogle.hideAiOverview,
          DEFAULT_SETTINGS.sites.google.hideAiOverview,
        ),
        hidePeopleAlsoAsk: asBoolean(
          rawGoogle.hidePeopleAlsoAsk,
          DEFAULT_SETTINGS.sites.google.hidePeopleAlsoAsk,
        ),
        hideDiscussions: asBoolean(
          rawGoogle.hideDiscussions,
          DEFAULT_SETTINGS.sites.google.hideDiscussions,
        ),
        hideShortVideos: asBoolean(
          rawGoogle.hideShortVideos,
          DEFAULT_SETTINGS.sites.google.hideShortVideos,
        ),
        hideSponsored: asBoolean(
          rawGoogle.hideSponsored,
          DEFAULT_SETTINGS.sites.google.hideSponsored,
        ),
        useStarterSpamList: asBoolean(
          rawGoogle.useStarterSpamList,
          DEFAULT_SETTINGS.sites.google.useStarterSpamList,
        ),
        showInlineBlockButton: asBoolean(
          rawGoogle.showInlineBlockButton,
          DEFAULT_SETTINGS.sites.google.showInlineBlockButton,
        ),
        blockedDomains: normalizeStringArray(rawGoogle.blockedDomains),
      },
      reddit: {
        enabled: asBoolean(rawReddit.enabled, DEFAULT_SETTINGS.sites.reddit.enabled),
        hidePromoted: asBoolean(
          rawReddit.hidePromoted,
          DEFAULT_SETTINGS.sites.reddit.hidePromoted,
        ),
        filterAiSlopPosts: asBoolean(
          rawReddit.filterAiSlopPosts,
          DEFAULT_SETTINGS.sites.reddit.filterAiSlopPosts,
        ),
        filterAiSlopComments: asBoolean(
          rawReddit.filterAiSlopComments,
          DEFAULT_SETTINGS.sites.reddit.filterAiSlopComments,
        ),
        collapseLowSignalComments: asBoolean(
          rawReddit.collapseLowSignalComments,
          DEFAULT_SETTINGS.sites.reddit.collapseLowSignalComments,
        ),
      },
      x: {
        enabled: asBoolean(rawX.enabled, DEFAULT_SETTINGS.sites.x.enabled),
        hidePromoted: asBoolean(rawX.hidePromoted, DEFAULT_SETTINGS.sites.x.hidePromoted),
        filterAiSlopTweets: asBoolean(
          rawX.filterAiSlopTweets,
          DEFAULT_SETTINGS.sites.x.filterAiSlopTweets,
        ),
        filterEngagementBait: asBoolean(
          rawX.filterEngagementBait,
          DEFAULT_SETTINGS.sites.x.filterEngagementBait,
        ),
        filterAiReplies: asBoolean(
          rawX.filterAiReplies,
          DEFAULT_SETTINGS.sites.x.filterAiReplies,
        ),
        hideWhoToFollow: asBoolean(
          rawX.hideWhoToFollow,
          DEFAULT_SETTINGS.sites.x.hideWhoToFollow,
        ),
        hideWhatsHappening: asBoolean(
          rawX.hideWhatsHappening,
          DEFAULT_SETTINGS.sites.x.hideWhatsHappening,
        ),
      },
      instagram: {
        enabled: asBoolean(
          rawInstagram.enabled,
          DEFAULT_SETTINGS.sites.instagram.enabled,
        ),
        hideReels: asBoolean(
          rawInstagram.hideReels,
          DEFAULT_SETTINGS.sites.instagram.hideReels,
        ),
        redirectReels: asBoolean(
          rawInstagram.redirectReels,
          DEFAULT_SETTINGS.sites.instagram.redirectReels,
        ),
        hideSponsored: asBoolean(
          rawInstagram.hideSponsored,
          DEFAULT_SETTINGS.sites.instagram.hideSponsored,
        ),
        hideSuggested: asBoolean(
          rawInstagram.hideSuggested,
          DEFAULT_SETTINGS.sites.instagram.hideSuggested,
        ),
      },
      facebook: {
        enabled: asBoolean(
          rawFacebook.enabled,
          DEFAULT_SETTINGS.sites.facebook.enabled,
        ),
        hideReels: asBoolean(
          rawFacebook.hideReels,
          DEFAULT_SETTINGS.sites.facebook.hideReels,
        ),
        hideSponsored: asBoolean(
          rawFacebook.hideSponsored,
          DEFAULT_SETTINGS.sites.facebook.hideSponsored,
        ),
        hideStories: asBoolean(
          rawFacebook.hideStories,
          DEFAULT_SETTINGS.sites.facebook.hideStories,
        ),
        hidePeopleYouMayKnow: asBoolean(
          rawFacebook.hidePeopleYouMayKnow,
          DEFAULT_SETTINGS.sites.facebook.hidePeopleYouMayKnow,
        ),
      },
      linkedin: {
        enabled: asBoolean(rawLinkedIn.enabled, DEFAULT_SETTINGS.sites.linkedin.enabled),
        hidePromoted: asBoolean(
          rawLinkedIn.hidePromoted,
          DEFAULT_SETTINGS.sites.linkedin.hidePromoted,
        ),
        hideSuggested: asBoolean(
          rawLinkedIn.hideSuggested,
          DEFAULT_SETTINGS.sites.linkedin.hideSuggested,
        ),
        hideSidebarClutter: asBoolean(
          rawLinkedIn.hideSidebarClutter,
          DEFAULT_SETTINGS.sites.linkedin.hideSidebarClutter,
        ),
        filterAiSlopPosts: asBoolean(
          rawLinkedIn.filterAiSlopPosts,
          DEFAULT_SETTINGS.sites.linkedin.filterAiSlopPosts,
        ),
      },
      tiktok: {
        enabled: asBoolean(rawTikTok.enabled, DEFAULT_SETTINGS.sites.tiktok.enabled),
        hideSponsored: asBoolean(
          rawTikTok.hideSponsored,
          DEFAULT_SETTINGS.sites.tiktok.hideSponsored,
        ),
        hideLiveCards: asBoolean(
          rawTikTok.hideLiveCards,
          DEFAULT_SETTINGS.sites.tiktok.hideLiveCards,
        ),
        hidePromoNags: asBoolean(
          rawTikTok.hidePromoNags,
          DEFAULT_SETTINGS.sites.tiktok.hidePromoNags,
        ),
      },
      threads: {
        enabled: asBoolean(rawThreads.enabled, DEFAULT_SETTINGS.sites.threads.enabled),
        hideSponsored: asBoolean(
          rawThreads.hideSponsored,
          DEFAULT_SETTINGS.sites.threads.hideSponsored,
        ),
        hideSuggested: asBoolean(
          rawThreads.hideSuggested,
          DEFAULT_SETTINGS.sites.threads.hideSuggested,
        ),
        filterAiSlopPosts: asBoolean(
          rawThreads.filterAiSlopPosts,
          DEFAULT_SETTINGS.sites.threads.filterAiSlopPosts,
        ),
      },
      twitch: {
        enabled: asBoolean(rawTwitch.enabled, DEFAULT_SETTINGS.sites.twitch.enabled),
        hidePromoted: asBoolean(
          rawTwitch.hidePromoted,
          DEFAULT_SETTINGS.sites.twitch.hidePromoted,
        ),
        hideAdBanners: asBoolean(
          rawTwitch.hideAdBanners,
          DEFAULT_SETTINGS.sites.twitch.hideAdBanners,
        ),
        hideSidebarClutter: asBoolean(
          rawTwitch.hideSidebarClutter,
          DEFAULT_SETTINGS.sites.twitch.hideSidebarClutter,
        ),
      },
      pinterest: {
        enabled: asBoolean(rawPinterest.enabled, DEFAULT_SETTINGS.sites.pinterest.enabled),
        hidePromoted: asBoolean(
          rawPinterest.hidePromoted,
          DEFAULT_SETTINGS.sites.pinterest.hidePromoted,
        ),
        hideShoppingClutter: asBoolean(
          rawPinterest.hideShoppingClutter,
          DEFAULT_SETTINGS.sites.pinterest.hideShoppingClutter,
        ),
        filterAiSlopPins: asBoolean(
          rawPinterest.filterAiSlopPins,
          DEFAULT_SETTINGS.sites.pinterest.filterAiSlopPins,
        ),
      },
      bluesky: {
        enabled: asBoolean(rawBluesky.enabled, DEFAULT_SETTINGS.sites.bluesky.enabled),
        hideSuggested: asBoolean(
          rawBluesky.hideSuggested,
          DEFAULT_SETTINGS.sites.bluesky.hideSuggested,
        ),
        hidePromos: asBoolean(rawBluesky.hidePromos, DEFAULT_SETTINGS.sites.bluesky.hidePromos),
        filterAiSlopPosts: asBoolean(
          rawBluesky.filterAiSlopPosts,
          DEFAULT_SETTINGS.sites.bluesky.filterAiSlopPosts,
        ),
      },
      quora: {
        enabled: asBoolean(rawQuora.enabled, DEFAULT_SETTINGS.sites.quora.enabled),
        hideSponsored: asBoolean(
          rawQuora.hideSponsored,
          DEFAULT_SETTINGS.sites.quora.hideSponsored,
        ),
        hideRelatedClutter: asBoolean(
          rawQuora.hideRelatedClutter,
          DEFAULT_SETTINGS.sites.quora.hideRelatedClutter,
        ),
        hideLoginNags: asBoolean(
          rawQuora.hideLoginNags,
          DEFAULT_SETTINGS.sites.quora.hideLoginNags,
        ),
        filterAiSlopAnswers: asBoolean(
          rawQuora.filterAiSlopAnswers,
          DEFAULT_SETTINGS.sites.quora.filterAiSlopAnswers,
        ),
      },
      bing: {
        enabled: asBoolean(rawBing.enabled, DEFAULT_SETTINGS.sites.bing.enabled),
        hideCopilotAi: asBoolean(
          rawBing.hideCopilotAi,
          DEFAULT_SETTINGS.sites.bing.hideCopilotAi,
        ),
        hideSponsored: asBoolean(
          rawBing.hideSponsored,
          DEFAULT_SETTINGS.sites.bing.hideSponsored,
        ),
        hideClutterModules: asBoolean(
          rawBing.hideClutterModules,
          DEFAULT_SETTINGS.sites.bing.hideClutterModules,
        ),
      },
      duckduckgo: {
        enabled: asBoolean(rawDuckDuckGo.enabled, DEFAULT_SETTINGS.sites.duckduckgo.enabled),
        hideAiAssist: asBoolean(
          rawDuckDuckGo.hideAiAssist,
          DEFAULT_SETTINGS.sites.duckduckgo.hideAiAssist,
        ),
        hideSponsored: asBoolean(
          rawDuckDuckGo.hideSponsored,
          DEFAULT_SETTINGS.sites.duckduckgo.hideSponsored,
        ),
      },
      medium: {
        enabled: asBoolean(rawMedium.enabled, DEFAULT_SETTINGS.sites.medium.enabled),
        hideMembershipNags: asBoolean(
          rawMedium.hideMembershipNags,
          DEFAULT_SETTINGS.sites.medium.hideMembershipNags,
        ),
        hideSidebarClutter: asBoolean(
          rawMedium.hideSidebarClutter,
          DEFAULT_SETTINGS.sites.medium.hideSidebarClutter,
        ),
        filterAiSlopPosts: asBoolean(
          rawMedium.filterAiSlopPosts,
          DEFAULT_SETTINGS.sites.medium.filterAiSlopPosts,
        ),
      },
      tumblr: {
        enabled: asBoolean(rawTumblr.enabled, DEFAULT_SETTINGS.sites.tumblr.enabled),
        hideSponsored: asBoolean(
          rawTumblr.hideSponsored,
          DEFAULT_SETTINGS.sites.tumblr.hideSponsored,
        ),
        hideSidebarClutter: asBoolean(
          rawTumblr.hideSidebarClutter,
          DEFAULT_SETTINGS.sites.tumblr.hideSidebarClutter,
        ),
        filterAiSlopPosts: asBoolean(
          rawTumblr.filterAiSlopPosts,
          DEFAULT_SETTINGS.sites.tumblr.filterAiSlopPosts,
        ),
      },
    },
  };
}

export function isFilteringPaused(
  settings: WebBroomSettings,
  now: number = Date.now(),
): boolean {
  if (!settings.globalEnabled) return true;
  if (settings.pause.pausedIndefinitely) return true;
  if (settings.pause.pausedUntil !== null && settings.pause.pausedUntil > now) {
    return true;
  }
  return false;
}

export function resolveDefaultStorage(): KeyValueStorage {
  const g = globalThis as unknown as {
    browser?: { storage?: { local?: KeyValueStorage } };
    chrome?: { storage?: { local?: KeyValueStorage } };
  };
  const backend = g.browser?.storage?.local ?? g.chrome?.storage?.local;
  if (backend) {
    return backend;
  }
  throw new Error('WebBroom storage backend is unavailable in this environment');
}

export async function getSettings(
  storage: KeyValueStorage = resolveDefaultStorage(),
): Promise<WebBroomSettings> {
  const result = await storage.get(SETTINGS_STORAGE_KEY);
  const raw = result[SETTINGS_STORAGE_KEY];
  return migrateSettings(raw);
}

export async function saveSettings(
  settings: WebBroomSettings,
  storage: KeyValueStorage = resolveDefaultStorage(),
): Promise<WebBroomSettings> {
  const normalized = migrateSettings(settings);
  await storage.set({ [SETTINGS_STORAGE_KEY]: normalized });
  return normalized;
}

export async function updateSettings(
  updater: (current: WebBroomSettings) => WebBroomSettings,
  storage: KeyValueStorage = resolveDefaultStorage(),
): Promise<WebBroomSettings> {
  const current = await getSettings(storage);
  const next = updater(current);
  return saveSettings(next, storage);
}

export async function addToAllowlist(
  kind: 'authors' | 'channels' | 'domains',
  entry: string,
  storage: KeyValueStorage = resolveDefaultStorage(),
): Promise<WebBroomSettings> {
  const clean = entry.trim().toLowerCase();
  if (!clean) return getSettings(storage);

  return updateSettings((current) => {
    const existing = current.allowlist[kind];
    if (existing.includes(clean)) return current;
    return {
      ...current,
      allowlist: {
        ...current.allowlist,
        [kind]: [...existing, clean],
      },
    };
  }, storage);
}

export async function addTrustedRedirectSite(
  hostname: string,
  storage: KeyValueStorage = resolveDefaultStorage(),
): Promise<WebBroomSettings> {
  const clean = normalizeHostname(hostname);
  if (!clean) return getSettings(storage);

  return updateSettings((current) => {
    if (current.antiRedirect.trustedSites.includes(clean)) return current;
    return {
      ...current,
      antiRedirect: {
        ...current.antiRedirect,
        trustedSites: [...current.antiRedirect.trustedSites, clean],
      },
    };
  }, storage);
}

export function setHostProtectionEnabled(
  settings: WebBroomSettings,
  hostname: string,
  enabled: boolean,
): WebBroomSettings {
  const clean = normalizeHostname(hostname);
  if (!clean) return settings;

  const nextAdAllow = enabled
    ? settings.adBlock.allowlistedSites.filter((h) => normalizeHostname(h) !== clean)
    : Array.from(new Set([...settings.adBlock.allowlistedSites, clean]));

  const nextTrusted = enabled
    ? settings.antiRedirect.trustedSites.filter((h) => normalizeHostname(h) !== clean)
    : Array.from(new Set([...settings.antiRedirect.trustedSites, clean]));

  return {
    ...settings,
    adBlock: {
      ...settings.adBlock,
      allowlistedSites: nextAdAllow,
    },
    antiRedirect: {
      ...settings.antiRedirect,
      trustedSites: nextTrusted,
    },
  };
}

export async function addBlockedDomain(
  hostnameOrRule: string,
  storage: KeyValueStorage = resolveDefaultStorage(),
): Promise<WebBroomSettings> {
  const trimmed = hostnameOrRule.trim();
  if (!trimmed) return getSettings(storage);

  const rule =
    trimmed.includes('://') || trimmed.startsWith('/')
      ? trimmed
      : domainToMatchPattern(trimmed);

  return updateSettings((current) => {
    const existing = current.sites.google.blockedDomains;
    if (existing.includes(rule)) return current;
    return {
      ...current,
      sites: {
        ...current.sites,
        google: {
          ...current.sites.google,
          blockedDomains: [...existing, rule],
        },
      },
    };
  }, storage);
}

export async function addBlockedChannel(
  channelNameOrHandle: string,
  storage: KeyValueStorage = resolveDefaultStorage(),
): Promise<WebBroomSettings> {
  const clean = channelNameOrHandle.trim();
  if (!clean) return getSettings(storage);

  return updateSettings((current) => {
    const existing = current.sites.youtube.blockedChannels;
    const exists = existing.some((c) => c.toLowerCase() === clean.toLowerCase());
    if (exists) return current;
    return {
      ...current,
      sites: {
        ...current.sites,
        youtube: {
          ...current.sites.youtube,
          blockedChannels: [...existing, clean],
        },
      },
    };
  }, storage);
}

export function exportSettingsJson(settings: WebBroomSettings): string {
  return JSON.stringify(migrateSettings(settings), null, 2);
}

export function importSettingsJson(jsonText: string): WebBroomSettings {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Invalid JSON format');
  }
  if (!isRecord(parsed)) {
    throw new Error('Settings backup must be a JSON object');
  }
  return migrateSettings(parsed);
}

export function formatDayKey(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function normalizeCounts(raw: unknown): CategoryCounts {
  const base = createEmptyCounts();
  if (!isRecord(raw)) return base;
  for (const key of ALL_STAT_CATEGORIES) {
    const val = raw[key];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      base[key] = Math.floor(val);
    }
  }
  return base;
}

export function normalizeStats(raw: unknown): StatsRecord {
  if (!isRecord(raw)) return structuredClone(DEFAULT_STATS);
  const daily: Record<string, CategoryCounts> = {};
  if (isRecord(raw.daily)) {
    for (const [dayKey, value] of Object.entries(raw.daily)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) {
        daily[dayKey] = normalizeCounts(value);
      }
    }
  }
  return {
    totals: normalizeCounts(raw.totals),
    daily,
  };
}

export async function getStats(
  storage: KeyValueStorage = resolveDefaultStorage(),
): Promise<StatsRecord> {
  const result = await storage.get(STATS_STORAGE_KEY);
  return normalizeStats(result[STATS_STORAGE_KEY]);
}

export async function recordBlockedEvents(
  delta: Partial<CategoryCounts>,
  storage: KeyValueStorage = resolveDefaultStorage(),
  now: Date = new Date(),
): Promise<StatsRecord> {
  const stats = await getStats(storage);
  const dayKey = formatDayKey(now);
  const dayBucket = stats.daily[dayKey] ?? createEmptyCounts();

  let hasChange = false;
  for (const cat of ALL_STAT_CATEGORIES) {
    const inc = delta[cat];
    if (typeof inc === 'number' && inc > 0) {
      stats.totals[cat] += Math.floor(inc);
      dayBucket[cat] += Math.floor(inc);
      hasChange = true;
    }
  }

  if (!hasChange) return stats;

  stats.daily[dayKey] = dayBucket;

  // Prune daily history older than 30 days
  const cutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const cutoffKey = formatDayKey(cutoff);
  for (const key of Object.keys(stats.daily)) {
    if (key < cutoffKey) {
      delete stats.daily[key];
    }
  }

  await storage.set({ [STATS_STORAGE_KEY]: stats });
  return stats;
}

export function getLast7DaysCounts(
  stats: StatsRecord,
  now: Date = new Date(),
): CategoryCounts {
  const sum = createEmptyCounts();

  for (let offset = 0; offset < 7; offset++) {
    const d = new Date(now.getTime() - offset * 24 * 60 * 60 * 1000);
    const key = formatDayKey(d);
    const bucket = stats.daily[key];
    if (!bucket) continue;
    for (const cat of ALL_STAT_CATEGORIES) {
      sum[cat] += bucket[cat];
    }
  }
  return sum;
}

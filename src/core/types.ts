export type SiteId =
  | 'youtube'
  | 'google'
  | 'reddit'
  | 'x'
  | 'instagram'
  | 'facebook'
  | 'linkedin'
  | 'tiktok'
  | 'threads'
  | 'twitch'
  | 'pinterest'
  | 'bluesky'
  | 'quora'
  | 'bing'
  | 'duckduckgo'
  | 'medium'
  | 'tumblr';

export type SlopActionMode = 'collapse' | 'hide' | 'badge';

export type SensitivityLevel = 'light' | 'balanced' | 'strict';

export type StatCategory =
  | 'shorts'
  | 'watched'
  | 'aiOverview'
  | 'aiSlop'
  | 'ads'
  | 'domains'
  | 'redirects';

export interface PauseState {
  pausedUntil: number | null;
  pausedIndefinitely: boolean;
}

export interface AllowlistSettings {
  authors: string[];
  channels: string[];
  domains: string[];
}

export interface AiSlopSettings {
  /** Optional opt-in switch (OFF by default so users choose whether to filter AI slop). */
  enabled: boolean;
  mode: SlopActionMode;
  sensitivity: SensitivityLevel;
}

export interface AdBlockSettings {
  enabled: boolean;
  blockAdsTrackers: boolean;
  blockPopunderNetworks: boolean;
  blockAnnoyances: boolean;
  cosmeticFiltering: boolean;
  antiAdblockBypass: boolean;
  youtubeAdSkip: boolean;
  allowlistedSites: string[];
}

export interface AntiRedirectSettings {
  enabled: boolean;
  blockPopunders: boolean;
  neutralizeOverlays: boolean;
  unwrapRedirectLinks: boolean;
  trustedSites: string[];
  allSitesEnabled: boolean;
}

export interface YouTubeSettings {
  enabled: boolean;
  hideShorts: boolean;
  redirectShorts: boolean;
  hideWatchedHome: boolean;
  hideWatchedSearch: boolean;
  hideWatchedSubscriptions: boolean;
  watchedThresholdPercent: number;
  hideMixes: boolean;
  hidePlayables: boolean;
  hideBreakingNews: boolean;
  filterClickbaitTitles: boolean;
  blockedChannels: string[];
  blockedKeywords: string[];
}

export interface GoogleSettings {
  enabled: boolean;
  hideAiOverview: boolean;
  hidePeopleAlsoAsk: boolean;
  hideDiscussions: boolean;
  hideShortVideos: boolean;
  hideSponsored: boolean;
  useStarterSpamList: boolean;
  showInlineBlockButton: boolean;
  blockedDomains: string[];
}

export interface RedditSettings {
  enabled: boolean;
  hidePromoted: boolean;
  filterAiSlopPosts: boolean;
  filterAiSlopComments: boolean;
  collapseLowSignalComments: boolean;
}

export interface XSettings {
  enabled: boolean;
  hidePromoted: boolean;
  filterAiSlopTweets: boolean;
  filterEngagementBait: boolean;
  filterAiReplies: boolean;
  hideWhoToFollow: boolean;
  hideWhatsHappening: boolean;
}

export interface InstagramSettings {
  enabled: boolean;
  hideReels: boolean;
  redirectReels: boolean;
  hideSponsored: boolean;
  hideSuggested: boolean;
}

export interface FacebookSettings {
  enabled: boolean;
  hideReels: boolean;
  hideSponsored: boolean;
  hideStories: boolean;
  hidePeopleYouMayKnow: boolean;
}

export interface LinkedInSettings {
  enabled: boolean;
  hidePromoted: boolean;
  hideSuggested: boolean;
  hideSidebarClutter: boolean;
  filterAiSlopPosts: boolean;
}

export interface TikTokSettings {
  enabled: boolean;
  hideSponsored: boolean;
  hideLiveCards: boolean;
  hidePromoNags: boolean;
}

export interface ThreadsSettings {
  enabled: boolean;
  hideSponsored: boolean;
  hideSuggested: boolean;
  filterAiSlopPosts: boolean;
}

export interface TwitchSettings {
  enabled: boolean;
  hidePromoted: boolean;
  hideAdBanners: boolean;
  hideSidebarClutter: boolean;
}

export interface PinterestSettings {
  enabled: boolean;
  hidePromoted: boolean;
  hideShoppingClutter: boolean;
  filterAiSlopPins: boolean;
}

export interface BlueskySettings {
  enabled: boolean;
  hideSuggested: boolean;
  hidePromos: boolean;
  filterAiSlopPosts: boolean;
}

export interface QuoraSettings {
  enabled: boolean;
  hideSponsored: boolean;
  hideRelatedClutter: boolean;
  hideLoginNags: boolean;
  filterAiSlopAnswers: boolean;
}

export interface BingSettings {
  enabled: boolean;
  hideCopilotAi: boolean;
  hideSponsored: boolean;
  hideClutterModules: boolean;
}

export interface DuckDuckGoSettings {
  enabled: boolean;
  hideAiAssist: boolean;
  hideSponsored: boolean;
}

export interface MediumSettings {
  enabled: boolean;
  hideMembershipNags: boolean;
  hideSidebarClutter: boolean;
  filterAiSlopPosts: boolean;
}

export interface TumblrSettings {
  enabled: boolean;
  hideSponsored: boolean;
  hideSidebarClutter: boolean;
  filterAiSlopPosts: boolean;
}

export interface WebBroomSettings {
  schemaVersion: 4;
  globalEnabled: boolean;
  pause: PauseState;
  aiSlop: AiSlopSettings;
  slopActionMode: SlopActionMode;
  sensitivity: SensitivityLevel;
  stripTrackingParams: boolean;
  allowlist: AllowlistSettings;
  adBlock: AdBlockSettings;
  antiRedirect: AntiRedirectSettings;
  sites: {
    youtube: YouTubeSettings;
    google: GoogleSettings;
    reddit: RedditSettings;
    x: XSettings;
    instagram: InstagramSettings;
    facebook: FacebookSettings;
    linkedin: LinkedInSettings;
    tiktok: TikTokSettings;
    threads: ThreadsSettings;
    twitch: TwitchSettings;
    pinterest: PinterestSettings;
    bluesky: BlueskySettings;
    quora: QuoraSettings;
    bing: BingSettings;
    duckduckgo: DuckDuckGoSettings;
    medium: MediumSettings;
    tumblr: TumblrSettings;
  };
}

export type CategoryCounts = Record<StatCategory, number>;

export interface StatsRecord {
  totals: CategoryCounts;
  daily: Record<string, CategoryCounts>;
}

export interface SessionTabStatus {
  site: SiteId | null;
  hostname: string;
  siteName?: string;
  url: string;
  counts: CategoryCounts;
  total: number;
  updatedAt: number;
}

export type SlopSignalCategory =
  | 'cliche'
  | 'cadence'
  | 'engagement-bait'
  | 'bot-reply'
  | 'exemption';

export interface SlopSignalMatch {
  id: string;
  category: SlopSignalCategory;
  label: string;
  weight: number;
  excerpt?: string;
}

export interface SlopScoreOptions {
  sensitivity?: SensitivityLevel;
  context?: 'post' | 'comment' | 'tweet';
  flagBotReplies?: boolean;
  flagEngagementBait?: boolean;
}

export interface SlopScoreResult {
  score: number;
  rawScore: number;
  threshold: number;
  verdict: 'clean' | 'slop';
  reasons: string[];
  matchedSignals: string[];
  matches: SlopSignalMatch[];
  exemptions: SlopSignalMatch[];
}

export interface ParsedDomainRule {
  raw: string;
  kind: 'match-pattern' | 'domain' | 'regex';
  hostPattern?: string;
  hostRegex?: RegExp;
  pathRegex?: RegExp;
  urlRegex?: RegExp;
}

export interface DomainParseResult {
  rules: ParsedDomainRule[];
  invalidLines: Array<{ lineNumber: number; line: string; error: string }>;
}

export type RuntimeMessage =
  | {
      type: 'REPORT_TAB_STATUS';
      site: SiteId | null;
      hostname?: string;
      siteName?: string;
      url: string;
      counts: CategoryCounts;
      delta?: Partial<CategoryCounts>;
    }
  | {
      type: 'REPORT_SUBFRAME_BLOCKED';
      delta: Partial<CategoryCounts>;
    }
  | {
      type: 'REPORT_REDIRECT_BLOCKED';
      url: string;
      blockedTarget: string;
    }
  | {
      type: 'GET_TAB_STATUS';
      tabId: number;
    }
  | {
      type: 'GET_SETTINGS';
    }
  | {
      type: 'GET_STATS';
    }
  | {
      type: 'RESET_STATS';
    }
  | {
      type: 'OPEN_ALLOWED_URL';
      url: string;
    };

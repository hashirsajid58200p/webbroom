import { createBingAdapter } from '@/adapters/bing';
import { createBlueskyAdapter } from '@/adapters/bluesky';
import { createDuckDuckGoAdapter } from '@/adapters/duckduckgo';
import { createFacebookAdapter } from '@/adapters/facebook';
import { createGoogleAdapter } from '@/adapters/google';
import { createInstagramAdapter } from '@/adapters/instagram';
import { createLinkedInAdapter } from '@/adapters/linkedin';
import { createMediumAdapter } from '@/adapters/medium';
import { createPinterestAdapter } from '@/adapters/pinterest';
import { createQuoraAdapter } from '@/adapters/quora';
import { createRedditAdapter } from '@/adapters/reddit';
import { createThreadsAdapter } from '@/adapters/threads';
import { createTikTokAdapter } from '@/adapters/tiktok';
import { createTumblrAdapter } from '@/adapters/tumblr';
import { createTwitchAdapter } from '@/adapters/twitch';
import type { AdapterCallbacks, SiteAdapter } from '@/adapters/types';
import { createUniversalAdapter } from '@/adapters/universal';
import { createXAdapter } from '@/adapters/x';
import { createYouTubeAdapter } from '@/adapters/youtube';
import type { SiteId } from './types';

export interface PlatformMeta {
  id: SiteId;
  label: string;
  domain: string;
  hasAiSlopSupport: boolean;
}

export const ALL_PLATFORMS: readonly PlatformMeta[] = [
  { id: 'youtube', label: 'YouTube', domain: 'youtube.com', hasAiSlopSupport: true },
  { id: 'google', label: 'Google Search', domain: 'google.com', hasAiSlopSupport: false },
  { id: 'reddit', label: 'Reddit', domain: 'reddit.com', hasAiSlopSupport: true },
  { id: 'x', label: 'X / Twitter', domain: 'x.com', hasAiSlopSupport: true },
  { id: 'instagram', label: 'Instagram', domain: 'instagram.com', hasAiSlopSupport: false },
  { id: 'facebook', label: 'Facebook', domain: 'facebook.com', hasAiSlopSupport: false },
  { id: 'linkedin', label: 'LinkedIn', domain: 'linkedin.com', hasAiSlopSupport: true },
  { id: 'tiktok', label: 'TikTok', domain: 'tiktok.com', hasAiSlopSupport: false },
  { id: 'threads', label: 'Threads', domain: 'threads.net', hasAiSlopSupport: true },
  { id: 'twitch', label: 'Twitch', domain: 'twitch.tv', hasAiSlopSupport: false },
  { id: 'pinterest', label: 'Pinterest', domain: 'pinterest.com', hasAiSlopSupport: true },
  { id: 'bluesky', label: 'Bluesky', domain: 'bsky.app', hasAiSlopSupport: true },
  { id: 'quora', label: 'Quora', domain: 'quora.com', hasAiSlopSupport: true },
  { id: 'bing', label: 'Bing Search', domain: 'bing.com', hasAiSlopSupport: false },
  { id: 'duckduckgo', label: 'DuckDuckGo', domain: 'duckduckgo.com', hasAiSlopSupport: false },
  { id: 'medium', label: 'Medium', domain: 'medium.com', hasAiSlopSupport: true },
  { id: 'tumblr', label: 'Tumblr', domain: 'tumblr.com', hasAiSlopSupport: true },
];

export const PLATFORM_MAP: Record<SiteId, PlatformMeta> = Object.fromEntries(
  ALL_PLATFORMS.map((p) => [p.id, p]),
) as Record<SiteId, PlatformMeta>;

export function createAdapterForSite(
  site: SiteId | null,
  callbacks: AdapterCallbacks = {},
): SiteAdapter {
  switch (site) {
    case 'youtube':
      return createYouTubeAdapter(callbacks);
    case 'google':
      return createGoogleAdapter(callbacks);
    case 'reddit':
      return createRedditAdapter(callbacks);
    case 'x':
      return createXAdapter(callbacks);
    case 'instagram':
      return createInstagramAdapter(callbacks);
    case 'facebook':
      return createFacebookAdapter();
    case 'linkedin':
      return createLinkedInAdapter(callbacks);
    case 'tiktok':
      return createTikTokAdapter();
    case 'threads':
      return createThreadsAdapter(callbacks);
    case 'twitch':
      return createTwitchAdapter();
    case 'pinterest':
      return createPinterestAdapter(callbacks);
    case 'bluesky':
      return createBlueskyAdapter(callbacks);
    case 'quora':
      return createQuoraAdapter(callbacks);
    case 'bing':
      return createBingAdapter();
    case 'duckduckgo':
      return createDuckDuckGoAdapter();
    case 'medium':
      return createMediumAdapter(callbacks);
    case 'tumblr':
      return createTumblrAdapter(callbacks);
    default:
      return createUniversalAdapter();
  }
}

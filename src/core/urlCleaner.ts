import type { SiteId } from './types';

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'fbclid',
  'gclid',
  'dclid',
  'msclkid',
  'si',
  'pp',
  'ref_src',
  'ref_url',
  'feature',
  'igsh',
  'igshid',
]);

/**
 * Matches regional Google search hosts (e.g. www.google.com, google.co.uk, www.google.com.pk).
 */
function isGoogleSearchHost(host: string): boolean {
  return /^(?:www\.)?google\.(?:com|co\.[a-z]{2}|com\.[a-z]{2}|[a-z]{2})$/.test(host);
}

/**
 * Extracts a clean display hostname without leading `www.`.
 */
export function extractCleanHostname(rawUrl: string | undefined): string {
  if (!rawUrl) return '';
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    return url.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

/**
 * Converts a YouTube Shorts URL (`/shorts/<videoId>`) to the standard watch player URL
 * (`/watch?v=<videoId>`), preserving timestamp/query params cleanly.
 */
export function getShortsRedirectUrl(rawUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase();
  if (host !== 'youtube.com' && !host.endsWith('.youtube.com')) {
    return null;
  }

  const match = /^\/shorts\/([A-Za-z0-9_-]{6,15})(?:\/)?$/.exec(url.pathname);
  if (!match || !match[1]) {
    return null;
  }

  const videoId = match[1];
  const watchUrl = new URL('/watch', `${url.protocol}//${url.host}`);
  watchUrl.searchParams.set('v', videoId);

  for (const [key, value] of url.searchParams.entries()) {
    if (key !== 'v') {
      watchUrl.searchParams.append(key, value);
    }
  }
  if (url.hash) {
    watchUrl.hash = url.hash;
  }

  return watchUrl.toString();
}

/**
 * Converts an Instagram Reels URL (`/reels/<id>` or `/reel/<id>`) to standard post view (`/p/<id>/`)
 * or home feed if on `/reels/`.
 */
export function getInstagramReelsRedirectUrl(rawUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase();
  if (host !== 'instagram.com' && !host.endsWith('.instagram.com')) {
    return null;
  }

  if (/^\/reels\/?$/.test(url.pathname)) {
    return `${url.protocol}//${url.host}/`;
  }

  const match = /^\/reels?\/([A-Za-z0-9_-]{5,24})\/?$/.exec(url.pathname);
  if (match?.[1]) {
    return `${url.protocol}//${url.host}/p/${match[1]}/`;
  }

  return null;
}

/**
 * Strips common tracking query parameters while preserving functional parameters
 * like YouTube's `v`, `t`, `list`, Google's `q`, etc.
 */
export function stripTrackingParams(rawUrl: string): string {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return rawUrl;
  }

  let changed = false;
  for (const key of Array.from(url.searchParams.keys())) {
    const lower = key.toLowerCase();
    if (TRACKING_PARAMS.has(lower) || lower.startsWith('utm_')) {
      url.searchParams.delete(key);
      changed = true;
    }
  }

  return changed ? url.toString() : rawUrl;
}

export function detectSiteFromUrl(rawUrl: string | undefined): SiteId | null {
  if (!rawUrl) return null;
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase();
  if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
    return 'youtube';
  }
  if (isGoogleSearchHost(host)) {
    return 'google';
  }
  if (host === 'reddit.com' || host.endsWith('.reddit.com')) {
    return 'reddit';
  }
  if (
    host === 'x.com' ||
    host === 'twitter.com' ||
    host.endsWith('.x.com') ||
    host.endsWith('.twitter.com')
  ) {
    return 'x';
  }
  if (host === 'instagram.com' || host.endsWith('.instagram.com')) {
    return 'instagram';
  }
  if (host === 'facebook.com' || host.endsWith('.facebook.com')) {
    return 'facebook';
  }
  if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) {
    return 'linkedin';
  }
  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
    return 'tiktok';
  }
  if (
    host === 'threads.net' ||
    host.endsWith('.threads.net') ||
    host === 'threads.com' ||
    host.endsWith('.threads.com')
  ) {
    return 'threads';
  }
  if (host === 'twitch.tv' || host.endsWith('.twitch.tv')) {
    return 'twitch';
  }
  if (/^(?:[a-z0-9-]+\.)?pinterest\.(?:com|co\.[a-z]{2}|[a-z]{2})$/.test(host)) {
    return 'pinterest';
  }
  if (host === 'bsky.app' || host.endsWith('.bsky.app')) {
    return 'bluesky';
  }
  if (host === 'quora.com' || host.endsWith('.quora.com')) {
    return 'quora';
  }
  if (host === 'bing.com' || host.endsWith('.bing.com')) {
    return 'bing';
  }
  if (host === 'duckduckgo.com' || host.endsWith('.duckduckgo.com')) {
    return 'duckduckgo';
  }
  if (host === 'medium.com' || host.endsWith('.medium.com')) {
    return 'medium';
  }
  if (host === 'tumblr.com' || host.endsWith('.tumblr.com')) {
    return 'tumblr';
  }
  return null;
}

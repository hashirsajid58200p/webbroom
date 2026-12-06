import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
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
import { createXAdapter } from '@/adapters/x';
import { createYouTubeAdapter } from '@/adapters/youtube';
import { unwrapPageRedirectLinks } from '@/core/overlayShield';
import { DEFAULT_SETTINGS } from '@/core/storage';
import type { WebBroomSettings } from '@/core/types';

function loadFixture(filename: string): Document {
  const html = readFileSync(
    resolve(__dirname, '..', 'e2e', 'fixtures', filename),
    'utf-8',
  );
  const parser = new DOMParser();
  return parser.parseFromString(html, 'text/html');
}

function cloneSettings(aiSlopEnabled = false): WebBroomSettings {
  const copy = structuredClone(DEFAULT_SETTINGS);
  copy.aiSlop.enabled = aiSlopEnabled;
  return copy;
}

describe('platform adapters (DOM fixture integration)', () => {
  it('YouTube adapter hides Shorts/watched/Mixes/Playables by default, and only collapses clickbait when AI Slop is toggled ON', () => {
    const doc = loadFixture('youtube.html');
    const settings = cloneSettings(false);
    const blockedChannels: string[] = [];

    const adapter = createYouTubeAdapter({
      onBlockChannel: (ch) => blockedChannels.push(ch),
    });

    // 1. Default (AI Slop OFF): Shorts/watched/Mixes/Playables hidden, clickbait untouched!
    const defaultRes = adapter.scan(doc, settings);
    expect(doc.documentElement.getAttribute('data-webbroom-yt-shorts')).toBe('1');
    expect(doc.getElementById('shorts-shelf')?.style.display).toBe('none');
    expect(doc.getElementById('nav-shorts')?.style.display).toBe('none');
    expect(doc.getElementById('playables-shelf')?.style.display).toBe('none');
    expect(doc.getElementById('mix-card')?.style.display).toBe('none');
    expect(doc.getElementById('card-watched')?.style.display).toBe('none');
    expect(doc.getElementById('card-clickbait')?.style.display).not.toBe('none');
    expect(defaultRes.counts.aiSlop).toBe(0);

    // 2. Turn optional AI Slop ON -> clickbait collapses cleanly
    settings.aiSlop.enabled = true;
    const res = adapter.scan(doc, settings);

    const clickbaitCard = doc.getElementById('card-clickbait')!;
    expect(clickbaitCard.style.display).toBe('none');
    const stub = doc.querySelector('[data-webbroom-ui="stub"]')!;
    expect(stub).not.toBeNull();

    // Clean technical video remains visible with Hide channel button
    const cleanCard = doc.getElementById('card-clean')!;
    expect(cleanCard.style.display).not.toBe('none');
    const hideChannelBtn = cleanCard.querySelector<HTMLButtonElement>(
      '[data-webbroom-ui="hide-channel"]',
    );
    expect(hideChannelBtn).not.toBeNull();
    hideChannelBtn!.click();
    expect(blockedChannels).toEqual(['Systems Craft']);

    // Clicking "Show anyway" reveals the clickbait card cleanly
    const showBtn = stub.shadowRoot!.querySelector<HTMLButtonElement>('button[data-action="show"]')!;
    showBtn.click();
    expect(clickbaitCard.style.display).not.toBe('none');

    expect(res.counts.shorts).toBeGreaterThanOrEqual(1);
    expect(res.counts.watched).toBe(1);
    expect(res.counts.aiSlop).toBe(1);
  });

  it('YouTube adapter mutes video during ad-showing and restores unmuted state once ad ends', () => {
    const parser = new DOMParser();
    const doc = parser.parseFromString(
      `<!doctype html><html><body>
        <div id="player" class="html5-video-player ad-showing">
          <video class="html5-main-video"></video>
        </div>
      </body></html>`,
      'text/html',
    );
    const settings = cloneSettings(false);
    const adapter = createYouTubeAdapter();
    const player = doc.getElementById('player')!;
    const video = doc.querySelector<HTMLVideoElement>('video')!;
    video.muted = false;

    adapter.scan(doc, settings);
    expect(video.muted).toBe(true);

    // Ad ends -> video must be unmuted automatically!
    player.classList.remove('ad-showing');
    adapter.scan(doc, settings);
    expect(video.muted).toBe(false);
  });

  it('Google adapter hides AI Overview, Sponsored, Short videos, SEO spam farm, and injects Block site on clean results', () => {
    const doc = loadFixture('google.html');
    const settings = cloneSettings();
    settings.sites.google.hidePeopleAlsoAsk = true;

    const blockedDomains: string[] = [];
    const adapter = createGoogleAdapter({
      onBlockDomain: (host) => blockedDomains.push(host),
    });

    const res = adapter.scan(doc, settings);

    expect(doc.getElementById('ai-overview-block')?.style.display).toBe('none');
    expect(doc.getElementById('tads')?.style.display).toBe('none');
    expect(doc.getElementById('paa-block')?.style.display).toBe('none');
    expect(doc.getElementById('short-videos-block')?.style.display).toBe('none');
    expect(doc.getElementById('spam-result')?.style.display).toBe('none');

    const cleanResult = doc.getElementById('clean-result')!;
    expect(cleanResult.style.display).not.toBe('none');

    const blockBtn = cleanResult.querySelector<HTMLButtonElement>(
      '[data-webbroom-ui="block-site"]',
    );
    expect(blockBtn).not.toBeNull();
    blockBtn!.click();
    expect(blockedDomains).toEqual(['developer.mozilla.org']);

    expect(res.counts.aiOverview).toBe(1);
    expect(res.counts.domains).toBe(1);
    expect(res.counts.ads).toBeGreaterThanOrEqual(2);
  });

  it('Reddit adapter hides promos always, and collapses AI slop & bot replies when optional AI Slop is enabled', () => {
    const doc = loadFixture('reddit.html');
    const settings = cloneSettings(false);
    const allowlistedAuthors: string[] = [];

    const adapter = createRedditAdapter({
      onAllowAuthor: (author) => {
        allowlistedAuthors.push(author);
        settings.allowlist.authors.push(author);
      },
    });

    // AI Slop OFF -> promos hidden, posts/comments untouched
    const offRes = adapter.scan(doc, settings);
    expect(doc.getElementById('sh-ad-1')?.style.display).toBe('none');
    expect(doc.getElementById('old-ad')?.style.display).toBe('none');
    expect(doc.getElementById('sh-slop-post')?.style.display).not.toBe('none');
    expect(offRes.counts.ads).toBe(2);
    expect(offRes.counts.aiSlop).toBe(0);

    // Enable optional AI Slop -> slop posts & bot comments collapse
    settings.aiSlop.enabled = true;
    const res = adapter.scan(doc, settings);

    expect(doc.getElementById('sh-slop-post')?.style.display).toBe('none');
    expect(doc.getElementById('sh-bot-comment')?.style.display).toBe('none');
    expect(doc.getElementById('old-slop-post')?.style.display).toBe('none');
    expect(doc.getElementById('old-bot-comment')?.style.display).toBe('none');
    expect(doc.getElementById('sh-clean-post')?.style.display).not.toBe('none');
    expect(doc.getElementById('sh-clean-comment')?.style.display).not.toBe('none');
    expect(res.counts.aiSlop).toBe(4);

    // Click Whitelist author on the first collapsed post stub
    const slopPost = doc.getElementById('sh-slop-post')!;
    const stub = slopPost.previousElementSibling as HTMLElement;
    const allowBtn = stub.shadowRoot!.querySelector<HTMLButtonElement>('button[data-action="allow"]')!;
    allowBtn.click();

    expect(allowlistedAuthors).toContain('growth_bot');
    expect(slopPost.style.display).not.toBe('none');

    adapter.scan(doc, settings);
    expect(slopPost.style.display).not.toBe('none');
  });

  it('X adapter hides promoted tweets & sidebar, collapses slop when enabled, and handles virtualized DOM recycling cleanly', () => {
    const doc = loadFixture('x.html');
    const settings = cloneSettings(true);
    const onAllowAuthor = vi.fn();

    const adapter = createXAdapter({ onAllowAuthor });
    const res = adapter.scan(doc, settings);

    expect(doc.getElementById('sidebar-wtf')?.style.display).toBe('none');
    expect(doc.getElementById('sidebar-trending')?.style.display).toBe('none');
    expect(doc.getElementById('cell-ad')?.style.display).toBe('none');
    expect(doc.getElementById('tweet-slop')?.style.display).toBe('none');
    expect(doc.getElementById('tweet-reply-bot')?.style.display).toBe('none');
    expect(doc.getElementById('tweet-clean')?.style.display).not.toBe('none');

    expect(res.counts.ads).toBe(1);
    expect(res.counts.aiSlop).toBe(2);

    // Simulate X virtualized DOM recycling: `#tweet-slop` gets recycled into a clean human tweet!
    const recycledArticle = doc.getElementById('tweet-slop')!;
    recycledArticle.querySelector('[data-testid="User-Name"]')!.innerHTML =
      '<a href="/rust_eng">@rust_eng</a>';
    recycledArticle.querySelector<HTMLAnchorElement>('a[href*="/status/"]')!.setAttribute(
      'href',
      '/rust_eng/status/9999',
    );
    recycledArticle.querySelector('[data-testid="tweetText"]')!.textContent =
      'Measured a 3x speedup after switching our parser to zero-copy slices in src/core/parser.rs.';

    adapter.scan(doc, settings);

    expect(recycledArticle.style.display).not.toBe('none');
    expect(
      doc.getElementById('cell-slop')?.querySelector('[data-webbroom-ui="stub"]'),
    ).toBeNull();
  });

  it('supports badge and hide AI slop modes cleanly when enabled', () => {
    const doc = loadFixture('reddit.html');
    const settings = cloneSettings(true);
    settings.aiSlop.mode = 'badge';

    const adapter = createRedditAdapter();
    adapter.scan(doc, settings);

    const slopPost = doc.getElementById('sh-slop-post')!;
    expect(slopPost.style.display).not.toBe('none');
    expect(doc.querySelector('[data-webbroom-ui="badge"]')).not.toBeNull();

    settings.aiSlop.mode = 'hide';
    adapter.scan(doc, settings);
    expect(slopPost.style.display).toBe('none');
    expect(doc.querySelector('[data-webbroom-ui="badge"]')).toBeNull();
    expect(doc.querySelector('[data-webbroom-ui="stub"]')).toBeNull();
  });

  it('Instagram adapter hides Reels nav, Reels posts, Sponsored posts, and keeps clean photo post', () => {
    const doc = loadFixture('instagram.html');
    const settings = cloneSettings();
    const adapter = createInstagramAdapter();

    const res = adapter.scan(doc, settings);
    expect(doc.getElementById('ig-nav-reels')?.style.display).toBe('none');
    expect(doc.getElementById('ig-sponsored-post')?.style.display).toBe('none');
    expect(doc.getElementById('ig-reel-post')?.style.display).toBe('none');
    expect(doc.getElementById('ig-clean-post')?.style.display).not.toBe('none');
    expect(res.counts.shorts).toBe(2);
    expect(res.counts.ads).toBe(1);
  });

  it('Facebook adapter hides Reels shelf, Sponsored unit, PYMK, and keeps clean friend post', () => {
    const doc = loadFixture('facebook.html');
    const settings = cloneSettings();
    const adapter = createFacebookAdapter();

    const res = adapter.scan(doc, settings);
    expect(doc.getElementById('fb-reels-shelf')?.style.display).toBe('none');
    expect(doc.getElementById('fb-sponsored-unit')?.style.display).toBe('none');
    expect(doc.getElementById('fb-pymk-unit')?.style.display).toBe('none');
    expect(doc.getElementById('fb-stories')?.style.display).not.toBe('none');
    expect(doc.getElementById('fb-clean-unit')?.style.display).not.toBe('none');
    expect(res.counts.shorts).toBe(1);
    expect(res.counts.ads).toBe(2);
  });

  it('LinkedIn adapter hides Promoted, Suggested, News sidebar, and only filters AI slop when enabled', () => {
    const doc = loadFixture('linkedin.html');
    const settings = cloneSettings(false);
    const adapter = createLinkedInAdapter();

    const resOff = adapter.scan(doc, settings);
    expect(doc.getElementById('li-news-module')?.style.display).toBe('none');
    expect(doc.getElementById('li-promoted')?.style.display).toBe('none');
    expect(doc.getElementById('li-suggested')?.style.display).toBe('none');
    expect(doc.getElementById('li-slop')?.style.display).not.toBe('none');
    expect(doc.getElementById('li-clean')?.style.display).not.toBe('none');
    expect(resOff.counts.ads).toBe(1);
    expect(resOff.counts.shorts).toBe(1);
    expect(resOff.counts.aiSlop).toBe(0);

    settings.aiSlop.enabled = true;
    const resOn = adapter.scan(doc, settings);
    expect(doc.getElementById('li-slop')?.style.display).toBe('none');
    expect(doc.getElementById('li-clean')?.style.display).not.toBe('none');
    expect(resOn.counts.aiSlop).toBe(1);
  });

  it('TikTok adapter hides Sponsored, LIVE cards, and promo nags while keeping clean creator video', () => {
    const doc = loadFixture('tiktok.html');
    const settings = cloneSettings();
    const adapter = createTikTokAdapter();

    const res = adapter.scan(doc, settings);
    expect(doc.getElementById('tt-promo-nag')?.style.display).toBe('none');
    expect(doc.getElementById('tt-sponsored')?.style.display).toBe('none');
    expect(doc.getElementById('tt-live')?.style.display).toBe('none');
    expect(doc.getElementById('tt-clean')?.style.display).not.toBe('none');
    expect(res.counts.ads).toBe(2);
    expect(res.counts.shorts).toBe(1);
  });

  it('Threads, Twitch, and Pinterest adapters hide sponsored & feed clutter cleanly', () => {
    const parser = new DOMParser();

    // Threads
    const thDoc = parser.parseFromString(
      `<article id="th-ad"><span>Sponsored</span></article><article id="th-clean"><span>Real human post</span></article>`,
      'text/html',
    );
    const thRes = createThreadsAdapter().scan(thDoc, cloneSettings());
    expect(thDoc.getElementById('th-ad')?.style.display).toBe('none');
    expect(thDoc.getElementById('th-clean')?.style.display).not.toBe('none');
    expect(thRes.counts.ads).toBe(1);

    // Twitch
    const twDoc = parser.parseFromString(
      `<div id="tw-banner" data-a-target="video-ad-banner">Ad</div><article id="tw-promo"><span>Promoted</span></article><article id="tw-clean"><span>Live Coding</span></article>`,
      'text/html',
    );
    const twRes = createTwitchAdapter().scan(twDoc, cloneSettings());
    expect(twDoc.getElementById('tw-banner')?.style.display).toBe('none');
    expect(twDoc.getElementById('tw-promo')?.style.display).toBe('none');
    expect(twDoc.getElementById('tw-clean')?.style.display).not.toBe('none');
    expect(twRes.counts.ads).toBe(2);

    // Pinterest
    const pinDoc = parser.parseFromString(
      `<div id="pin-ad" data-test-id="pin-promoted">Promoted</div><div id="pin-shop" data-test-id="pin"><span>Shop similar</span></div><div id="pin-clean" data-test-id="pin"><span>Architecture sketch</span></div>`,
      'text/html',
    );
    const pinRes = createPinterestAdapter().scan(pinDoc, cloneSettings());
    expect(pinDoc.getElementById('pin-ad')?.style.display).toBe('none');
    expect(pinDoc.getElementById('pin-shop')?.style.display).toBe('none');
    expect(pinDoc.getElementById('pin-clean')?.style.display).not.toBe('none');
    expect(pinRes.counts.ads).toBe(1);
    expect(pinRes.counts.shorts).toBe(1);
  });

  it('Bluesky, Quora, Bing, DuckDuckGo, Medium, and Tumblr adapters clean ads, AI boxes, and clutter', () => {
    const parser = new DOMParser();

    // Bluesky
    const bskyDoc = parser.parseFromString(
      `<div id="bs-trend" data-testid="trendingTopics">Trending</div><div id="bs-promo" data-testid="promoBanner">Download the app</div><article id="bs-clean">Real human post</article>`,
      'text/html',
    );
    const bskyRes = createBlueskyAdapter().scan(bskyDoc, cloneSettings());
    expect(bskyDoc.getElementById('bs-trend')?.style.display).toBe('none');
    expect(bskyDoc.getElementById('bs-promo')?.style.display).toBe('none');
    expect(bskyDoc.getElementById('bs-clean')?.style.display).not.toBe('none');
    expect(bskyRes.total).toBe(2);

    // Quora
    const quoraDoc = parser.parseFromString(
      `<div id="q-ad" data-testid="sponsored_story">Sponsored</div><div id="q-nag" class="SignupWall">Sign in</div><article id="q-clean">Detailed human answer</article>`,
      'text/html',
    );
    const quoraRes = createQuoraAdapter().scan(quoraDoc, cloneSettings());
    expect(quoraDoc.getElementById('q-ad')?.style.display).toBe('none');
    expect(quoraDoc.getElementById('q-nag')?.style.display).toBe('none');
    expect(quoraDoc.getElementById('q-clean')?.style.display).not.toBe('none');
    expect(quoraRes.counts.ads).toBe(2);

    // Bing
    const bingDoc = parser.parseFromString(
      `<div id="b_sydConvCont">Copilot answer</div><li id="b-ad" class="b_ad">Ad</li><li id="b-clean">Organic result</li>`,
      'text/html',
    );
    const bingRes = createBingAdapter().scan(bingDoc, cloneSettings());
    expect(bingDoc.getElementById('b_sydConvCont')?.style.display).toBe('none');
    expect(bingDoc.getElementById('b-ad')?.style.display).toBe('none');
    expect(bingDoc.getElementById('b-clean')?.style.display).not.toBe('none');
    expect(bingRes.counts.aiOverview).toBe(1);
    expect(bingRes.counts.ads).toBe(1);

    // DuckDuckGo
    const ddgDoc = parser.parseFromString(
      `<div id="ddg-ai" data-testid="duckassist">AI summary</div><li id="ddg-ad" data-layout="ad">Sponsored</li><li id="ddg-clean">Organic</li>`,
      'text/html',
    );
    const ddgRes = createDuckDuckGoAdapter().scan(ddgDoc, cloneSettings());
    expect(ddgDoc.getElementById('ddg-ai')?.style.display).toBe('none');
    expect(ddgDoc.getElementById('ddg-ad')?.style.display).toBe('none');
    expect(ddgDoc.getElementById('ddg-clean')?.style.display).not.toBe('none');
    expect(ddgRes.counts.aiOverview).toBe(1);
    expect(ddgRes.counts.ads).toBe(1);

    // Medium
    const medDoc = parser.parseFromString(
      `<div id="m-nag" data-testid="membership-banner">Become a member</div><aside><div id="m-side" data-testid="staff-picks">Staff picks</div></aside><article id="m-clean">Engineering post</article>`,
      'text/html',
    );
    const medRes = createMediumAdapter().scan(medDoc, cloneSettings());
    expect(medDoc.getElementById('m-nag')?.style.display).toBe('none');
    expect(medDoc.getElementById('m-side')?.style.display).toBe('none');
    expect(medDoc.getElementById('m-clean')?.style.display).not.toBe('none');
    expect(medRes.total).toBe(2);

    // Tumblr
    const tumDoc = parser.parseFromString(
      `<article id="t-ad"><span>Blazed</span></article><div id="t-side" data-testid="recommended-blogs">Blogs</div><article id="t-clean">Human art post</article>`,
      'text/html',
    );
    const tumRes = createTumblrAdapter().scan(tumDoc, cloneSettings());
    expect(tumDoc.getElementById('t-ad')?.style.display).toBe('none');
    expect(tumDoc.getElementById('t-side')?.style.display).toBe('none');
    expect(tumDoc.getElementById('t-clean')?.style.display).not.toBe('none');
    expect(tumRes.total).toBe(2);
  });

  it('unwraps redirect wrapper links on pages cleanly', () => {
    const doc = loadFixture('redirect-trap.html');
    const count = unwrapPageRedirectLinks(doc);
    expect(count).toBe(1);
    expect(doc.getElementById('wrapped-link')?.getAttribute('href')).toBe(
      'https://developer.mozilla.org/en-US/',
    );
  });
});

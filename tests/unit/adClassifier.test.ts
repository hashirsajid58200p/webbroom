import { describe, expect, it } from 'vitest';
import {
  classifyDisplayElement,
  classifyVideoAdState,
  isLegitimateVideoEmbedFrame,
} from '@/core/adClassifier';
import { scanAndNeutralizeOverlays } from '@/core/overlayShield';
import { DEFAULT_SETTINGS } from '@/core/storage';
import { createUniversalAdBlocker } from '@/core/universalAdBlocker';

function makeRect(w: number, h: number): DOMRect {
  return {
    width: w,
    height: h,
    top: 80,
    left: 20,
    right: 20 + w,
    bottom: 80 + h,
    x: 20,
    y: 80,
    toJSON() {},
  } as DOMRect;
}

describe('adClassifier (On-Device Dynamic Ad vs Content Engine)', () => {
  it('strictly protects scrolling media carousels and rated movie cards from false positives', () => {
    const parser = new DOMParser();
    const doc = parser.parseFromString(
      `<!doctype html><html><body>
        <div id="media-carousel" class="movie-slider">
          <a href="https://catalog.example.test/movie-1" target="_blank" rel="nofollow"><img src="https://cdn.site/p1.jpg" /></a>
          <a href="https://catalog.example.test/movie-2" target="_blank" rel="nofollow"><img src="https://cdn.site/p2.jpg" /></a>
          <a href="https://catalog.example.test/movie-3" target="_blank" rel="nofollow"><img src="https://cdn.site/p3.jpg" /></a>
          <a href="https://catalog.example.test/movie-4" target="_blank" rel="nofollow"><img src="https://cdn.site/p4.jpg" /></a>
        </div>
        <div id="catalog-card">
          <a href="https://streamhub.example.test/movie/1379537" target="_blank" rel="nofollow">
            <span>★ 6.4</span>
            <img src="https://cdn.example.test/posters/gallerist.jpg" />
            <span>The Gallerist</span>
            <span>2026 · Film</span>
          </a>
        </div>
      </body></html>`,
      'text/html',
    );

    const carousel = doc.getElementById('media-carousel')!;
    const movieCard = doc.getElementById('catalog-card')!;
    carousel.getBoundingClientRect = () => makeRect(1200, 145);
    movieCard.getBoundingClientRect = () => makeRect(240, 320);

    const carouselRes = classifyDisplayElement(carousel, doc.defaultView!, 'https://movies.example.test/');
    expect(carouselRes.isAd).toBe(false);
    expect(carouselRes.vetoedBy).toBe('content-carousel-grid');

    const cardRes = classifyDisplayElement(movieCard, doc.defaultView!, 'https://streamhub.example.test/');
    expect(cardRes.isAd).toBe(false);
    expect(cardRes.vetoedBy).toBe('content-card-metadata');
  });

  it('protects legitimate streaming video embed iframes (even at initial 300x150 size) while catching ad iframes', () => {
    const parser = new DOMParser();
    const doc = parser.parseFromString(
      `<!doctype html><html><body>
        <div class="video-player">
          <iframe id="streaming-embed" src="https://player.vimeo.com/video/1379537" allowfullscreen allow="autoplay; fullscreen; encrypted-media"></iframe>
        </div>
        <iframe id="unknown-embed" src="https://cdn-stream-host.example/e/abc" allow="fullscreen; encrypted-media"></iframe>
        <iframe id="ad-frame" src="https://googleads.g.doubleclick.net/ad?z=1" width="300" height="250"></iframe>
        <iframe id="fp-banner" src="https://partner.example/banner" width="300" height="250"></iframe>
      </body></html>`,
      'text/html',
    );

    const streaming = doc.getElementById('streaming-embed') as HTMLIFrameElement;
    const unknownEmbed = doc.getElementById('unknown-embed') as HTMLIFrameElement;
    const adFrame = doc.getElementById('ad-frame') as HTMLIFrameElement;
    const fpBanner = doc.getElementById('fp-banner') as HTMLIFrameElement;

    expect(isLegitimateVideoEmbedFrame(streaming, 300, 150, 'https://streamhub.example.test/')).toBe(true);
    expect(isLegitimateVideoEmbedFrame(unknownEmbed, 300, 250, 'https://streamhub.example.test/')).toBe(true);
    expect(isLegitimateVideoEmbedFrame(adFrame, 300, 250, 'https://video.example.test/')).toBe(false);
    expect(isLegitimateVideoEmbedFrame(fpBanner, 300, 250, 'https://www.example.com/')).toBe(false);
  });

  it('never mistakes real movies with Skip 10s / Skip Intro / AD audio controls for pre-roll ads, while catching real VAST ads', () => {
    const parser = new DOMParser();
    const doc = parser.parseFromString(
      `<!doctype html><html><body>
        <div id="real-movie-player" class="video-player">
          <video id="real-movie" controls></video>
          <div class="vjs-control-bar">
            <button aria-label="Skip forward 10 seconds">Skip 10s</button>
            <button aria-label="Skip Intro">Skip Intro</button>
            <button aria-label="Audio Description">AD</button>
            <span>00:45</span>
          </div>
        </div>
        <div id="vast-player" class="video-player vjs-ad-playing">
          <video id="ad-video" controls></video>
          <button id="real-skip-ad" class="skip-ad">Skip Ad</button>
        </div>
      </body></html>`,
      'text/html',
    );

    const realMovie = doc.getElementById('real-movie') as HTMLVideoElement;
    Object.defineProperty(realMovie, 'duration', { configurable: true, value: 5400 });

    const realShortClip = doc.createElement('video');
    Object.defineProperty(realShortClip, 'duration', { configurable: true, value: 45 });
    doc.getElementById('real-movie-player')!.appendChild(realShortClip);

    const adVideo = doc.getElementById('ad-video') as HTMLVideoElement;
    Object.defineProperty(adVideo, 'duration', { configurable: true, value: 15 });

    // Real 90-minute movie AND real 45s clip with Skip 10s / Skip Intro / AD button -> NEVER treated as ad!
    expect(classifyVideoAdState(realMovie, doc.defaultView!).isAd).toBe(false);
    expect(classifyVideoAdState(realShortClip, doc.defaultView!).isAd).toBe(false);

    // Real VAST pre-roll ad -> detected with skip button!
    const adState = classifyVideoAdState(adVideo, doc.defaultView!);
    expect(adState.isAd).toBe(true);
    expect(adState.skipButton?.id).toBe('real-skip-ad');
  });

  it('blocks SVG-badged ad tiles, top promo banners, and <header> playback adblock bars without breaking <header> or player click layers', () => {
    const parser = new DOMParser();
    const doc = parser.parseFromString(
      `<!doctype html><html><body>
        <header id="site-header">
          <nav id="site-nav"><a href="/">Home</a></nav>
          <div id="playback-warn-bar">
            If you are having issues with video playback, please try disabling Adblock or contact Adblock support to fix the issue
          </div>
        </header>
        <div id="top-promo-strip">
          <a href="https://adsterra.com/promo" target="_blank">
            <img src="https://cdn.example/banner.jpg" />
            <span>CYBER WEEK SALE TRY FOR FREE</span>
          </a>
        </div>
        <li id="sponsored-tile">
          <a href="/go/promo"><img src="https://cdn.site/creative.jpg" /></a>
          <svg><text>Ad</text></svg>
        </li>
        <div id="main-player" class="video-player">
          <video id="main-vid" controls></video>
          <div id="legit-play-layer" class="vjs-poster" aria-label="Play video" style="position:absolute;inset:0;z-index:999;background:transparent;"></div>
        </div>
      </body></html>`,
      'text/html',
    );

    const topBanner = doc.getElementById('top-promo-strip')!;
    const sponsoredTile = doc.getElementById('sponsored-tile')!;
    const mainVid = doc.getElementById('main-vid')!;
    const playLayer = doc.getElementById('legit-play-layer')!;

    topBanner.getBoundingClientRect = () => makeRect(1280, 100);
    sponsoredTile.getBoundingClientRect = () => makeRect(310, 210);
    mainVid.getBoundingClientRect = () => makeRect(800, 450);
    playLayer.getBoundingClientRect = () => makeRect(800, 450);

    const blocker = createUniversalAdBlocker();
    blocker.scan(doc, structuredClone(DEFAULT_SETTINGS));

    // Playback warning bar hidden, while <header> & <nav> stay intact!
    expect(doc.getElementById('playback-warn-bar')?.style.display).toBe('none');
    expect(doc.getElementById('site-header')?.style.display).not.toBe('none');
    expect(doc.getElementById('site-nav')?.style.display).not.toBe('none');

    // Ads hidden
    expect(topBanner.style.display).toBe('none');
    expect(sponsoredTile.style.display).toBe('none');

    // Legitimate click-to-play overlay inside .video-player is NEVER disabled by overlayShield!
    const neutralized = scanAndNeutralizeOverlays(doc);
    expect(neutralized).toBe(0);
    expect(playLayer.style.pointerEvents).not.toBe('none');
  });
});

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@/core/storage';
import { createUniversalAdBlocker } from '@/core/universalAdBlocker';

function loadStreamingFixture(): Document {
  const html = readFileSync(
    resolve(__dirname, '..', 'e2e', 'fixtures', 'streaming-portal.html'),
    'utf-8',
  ).replace(
    'src="https://highperformanceformat.com/ad-banner.html"',
    'name="adsterra-adframe"',
  );
  const parser = new DOMParser();
  return parser.parseFromString(html, 'text/html');
}

describe('universalAdBlocker', () => {
  it('hides banner ads, third-party ad iframes, sticky banners, and anti-adblock modal walls while preserving video player', () => {
    const doc = loadStreamingFixture();
    const settings = structuredClone(DEFAULT_SETTINGS);
    const blocker = createUniversalAdBlocker();

    const blocked = blocker.scan(doc, settings);

    expect(doc.documentElement.getAttribute('data-webbroom-cosmetic')).toBe('1');
    expect(doc.getElementById('top-adsense')?.style.display).toBe('none');
    expect(doc.getElementById('adsterra-frame')?.style.display).toBe('none');
    expect(doc.getElementById('sticky-bottom-ad')?.style.display).toBe('none');
    expect(doc.getElementById('x9k-bar')?.style.display).toBe('none');
    expect(doc.getElementById('anti-adblock-wall')?.style.display).toBe('none');

    // Legitimate video player & episode title must remain intact
    expect(doc.getElementById('stream-player')?.style.display).not.toBe('none');
    expect(doc.getElementById('episode-title')?.style.display).not.toBe('none');
    expect(blocked).toBeGreaterThanOrEqual(5);

    // Disabling AdBlocker cleanly restores hidden elements
    settings.adBlock.enabled = false;
    blocker.scan(doc, settings);
    expect(doc.documentElement.getAttribute('data-webbroom-cosmetic')).toBeNull();
    expect(doc.getElementById('top-adsense')?.style.display).not.toBe('none');
    expect(doc.getElementById('anti-adblock-wall')?.style.display).not.toBe('none');
  });

  it('hides sidebar adContainer/300x250 Ad-badged boxes and in-player promo overlays while keeping real related videos', () => {
    const parser = new DOMParser();
    const doc = parser.parseFromString(
      `<!doctype html><html><body>
        <div class="video-player" style="position:relative;">
          <video id="main-vid"></video>
          <div id="promo-pill" style="position:absolute;top:12px;left:12px;">
            <a href="https://promo.example/full" target="_blank">Upgrade to premium to watch the full video</a>
          </div>
        </div>
        <aside>
          <div id="sidebar-ad" class="adContainer">
            <span>Ad</span>
            <a href="https://adsterra.com/click?z=1" target="_blank"><img src="https://cdn.adsterra.com/banner.jpg" /></a>
          </div>
          <div id="related-video">
            <a href="/watch?v=99"><span>Podcast episode — 25:53</span></a>
          </div>
        </aside>
      </body></html>`,
      'text/html',
    );

    const settings = structuredClone(DEFAULT_SETTINGS);
    const blocker = createUniversalAdBlocker();
    const blocked = blocker.scan(doc, settings);

    expect(doc.getElementById('sidebar-ad')?.style.display).toBe('none');
    expect(doc.getElementById('promo-pill')?.style.display).toBe('none');
    expect(doc.getElementById('main-vid')?.style.display).not.toBe('none');
    expect(doc.getElementById('related-video')?.style.display).not.toBe('none');
    expect(blocked).toBeGreaterThanOrEqual(2);
  });

  it('bypasses FundingChoices walls, removes forced content blur, and leaves offscreen bait elements intact', () => {
    const parser = new DOMParser();
    const doc = parser.parseFromString(
      `<!doctype html><html style="overflow:hidden"><body style="overflow:hidden">
        <div id="bait-div" class="adsbox ad-banner" style="position:absolute;left:-9999px;width:1px;height:1px;">&nbsp;</div>
        <main id="article-main" style="filter: blur(8px); pointer-events: none;">
          <h1>Readable News Article</h1>
        </main>
        <div id="fc-wall" class="fc-ab-root" style="position:fixed;inset:0;z-index:9999;">
          Please allow ads on this site to continue reading.
        </div>
      </body></html>`,
      'text/html',
    );

    const settings = structuredClone(DEFAULT_SETTINGS);
    const blocker = createUniversalAdBlocker();
    blocker.scan(doc, settings);

    expect(doc.documentElement.getAttribute('data-webbroom-antiadblock')).toBe('1');
    expect(doc.getElementById('fc-wall')?.style.display).toBe('none');
    expect(doc.getElementById('article-main')?.style.filter).toBe('none');
    expect(doc.body.style.overflow).toBe('auto');
    // Offscreen bait element must remain untouched so site offsetHeight checks pass!
    expect(doc.getElementById('bait-div')?.style.display).not.toBe('none');
  });

  it('bypasses image-based DISABLE ADBLOCK modals, top warning bars, and hides first-party 300x250 & 728x90 iframes while keeping empty bait intact', () => {
    const parser = new DOMParser();
    const doc = parser.parseFromString(
      `<!doctype html><html style="overflow:hidden"><body style="overflow:hidden">
        <div id="empty-bait" class="ad-banner" style="height:1px">&nbsp;</div>
        <ins id="empty-adsense" class="adsbygoogle" style="height:1px"></ins>

        <div id="top-warn" style="position:fixed;top:0;left:0;right:0;height:40px;z-index:9999;">Ad Blocker Detected!</div>
        <div id="img-modal" style="position:fixed;inset:0;z-index:99999;">
          <img src="/assets/disable-adblock-shield.png" alt="Disable AdBlock" />
        </div>

        <main id="page-body" style="filter: blur(6px);">
          <div id="sidebar-wrap"><iframe id="fp-300x250" width="300" height="250" name="fp-ad"></iframe></div>
          <div id="under-wrap"><iframe id="fp-728x90" width="728" height="90" name="fp-lead"></iframe></div>
          <div id="real-related" style="width:300px;height:250px;">
            <a href="/view_video.php?v=1"><span>28:06</span><h3>Related Video Title</h3></a>
          </div>
        </main>
      </body></html>`,
      'text/html',
    );

    const settings = structuredClone(DEFAULT_SETTINGS);
    const blocker = createUniversalAdBlocker();
    blocker.scan(doc, settings);

    // Empty bait elements remain visible (stealth!)
    expect(doc.getElementById('empty-bait')?.style.display).not.toBe('none');
    expect(doc.getElementById('empty-adsense')?.style.display).not.toBe('none');

    // Image-based modal + top warning bar dismissed & page unblurred
    expect(doc.getElementById('top-warn')?.style.display).toBe('none');
    expect(doc.getElementById('img-modal')?.style.display).toBe('none');
    expect(doc.getElementById('page-body')?.style.filter).toBe('none');

    // First-party IAB ad iframes + wrappers collapsed; real related video preserved
    expect(doc.getElementById('fp-300x250')?.style.display).toBe('none');
    expect(doc.getElementById('sidebar-wrap')?.style.display).toBe('none');
    expect(doc.getElementById('fp-728x90')?.style.display).toBe('none');
    expect(doc.getElementById('under-wrap')?.style.display).toBe('none');
    expect(doc.getElementById('real-related')?.style.display).not.toBe('none');
  });

  it('persistently hides 300x250 autoplay <video> Ad-badged tiles across repeated scans without un-hiding on 0x0 rect', () => {
    const parser = new DOMParser();
    const doc = parser.parseFromString(
      `<!doctype html><html><body>
        <ul>
          <li id="promo-video-tile">
            <span class="ad-label">Ad</span>
            <a href="https://adsterra.com/promo" target="_blank">
              <video id="ad-video" autoplay loop></video>
            </a>
          </li>
          <li id="real-card">
            <a href="/watch?v=123"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" /><span>28:25</span></a>
          </li>
        </ul>
      </body></html>`,
      'text/html',
    );

    const tile = doc.getElementById('promo-video-tile')!;
    const realCard = doc.getElementById('real-card')!;
    const adVideo = doc.getElementById('ad-video') as HTMLVideoElement;

    // Simulate real browser geometry: 300x250 when visible, 0x0 once display:none!
    tile.getBoundingClientRect = () =>
      tile.style.display === 'none'
        ? ({ width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON() {} } as DOMRect)
        : ({ width: 300, height: 250, top: 100, left: 800, right: 1100, bottom: 350, x: 800, y: 100, toJSON() {} } as DOMRect);
    realCard.getBoundingClientRect = () =>
      ({ width: 300, height: 250, top: 400, left: 800, right: 1100, bottom: 650, x: 800, y: 400, toJSON() {} } as DOMRect);

    const settings = structuredClone(DEFAULT_SETTINGS);
    const blocker = createUniversalAdBlocker();

    // Scan #1 hides the <video> ad tile and mutes its video
    const count1 = blocker.scan(doc, settings);
    expect(count1).toBeGreaterThanOrEqual(1);
    expect(tile.style.display).toBe('none');
    expect(adVideo.muted).toBe(true);
    expect(realCard.style.display).not.toBe('none');

    // Scan #2 (after rect collapsed to 0x0) MUST keep it hidden — never un-hide!
    const count2 = blocker.scan(doc, settings);
    expect(count2).toBeGreaterThanOrEqual(1);
    expect(tile.style.display).toBe('none');

    // Turning off protection restores it cleanly
    settings.adBlock.enabled = false;
    blocker.scan(doc, settings);
    expect(tile.style.display).not.toBe('none');
  });

  it('hides in-flow "please try disabling Adblock" notice bars and blob: 300x250 ad tiles while keeping real video cards', () => {
    const parser = new DOMParser();
    const doc = parser.parseFromString(
      `<!doctype html><html><body>
        <div id="adblock-notice-bar">
          <span>If you are having issues with video playback, please try disabling Adblock or contact Adblock support to fix the issue</span>
        </div>
        <ul>
          <li id="blob-ad-tile">
            <a href="https://www.video.example.test/adclick?id=12345"><img src="blob:https://www.video.example.test/abc-123" /></a>
          </li>
          <li id="normal-video-card">
            <a href="/watch?v=999"><img src="https://cdn.video.example.test/thumb.jpg" /><span>12:26</span></a>
          </li>
        </ul>
      </body></html>`,
      'text/html',
    );

    const blobTile = doc.getElementById('blob-ad-tile')!;
    const normalCard = doc.getElementById('normal-video-card')!;
    blobTile.getBoundingClientRect = () =>
      blobTile.style.display === 'none'
        ? ({ width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON() {} } as DOMRect)
        : ({ width: 300, height: 250, top: 120, left: 800, right: 1100, bottom: 370, x: 800, y: 120, toJSON() {} } as DOMRect);
    normalCard.getBoundingClientRect = () =>
      ({ width: 300, height: 250, top: 120, left: 20, right: 320, bottom: 370, x: 20, y: 120, toJSON() {} } as DOMRect);

    const settings = structuredClone(DEFAULT_SETTINGS);
    const blocker = createUniversalAdBlocker();

    blocker.scan(doc, settings);
    expect(doc.getElementById('adblock-notice-bar')?.style.display).toBe('none');
    expect(blobTile.style.display).toBe('none');
    expect(normalCard.style.display).not.toBe('none');

    // Scan #2 keeps both permanently hidden
    blocker.scan(doc, settings);
    expect(doc.getElementById('adblock-notice-bar')?.style.display).toBe('none');
    expect(blobTile.style.display).toBe('none');
  });

  it('fast-forwards HTML5 pre-roll video ads, clicks Skip, restores mute on real content, and ignores normal videos', () => {
    const parser = new DOMParser();
    const doc = parser.parseFromString(
      `<!doctype html><html><body>
        <div id="media-player" class="video-player">
          <video id="preroll-vid" controls></video>
          <span id="ad-badge">AD</span>
          <span id="ad-timer">00:14</span>
          <a id="ad-cta" href="https://ads.doubleclick.net/click?c=123">Sponsor</a>
          <button id="skip-btn" class="skip-ad" type="button">Skip Ad</button>
        </div>
        <div id="hover-preview-wrap" class="card">
          <video id="hover-preview" autoplay loop></video>
        </div>
      </body></html>`,
      'text/html',
    );

    const prerollVideo = doc.getElementById('preroll-vid') as HTMLVideoElement;
    const hoverPreview = doc.getElementById('hover-preview') as HTMLVideoElement;
    const skipBtn = doc.getElementById('skip-btn') as HTMLButtonElement;
    let skipClicked = false;
    skipBtn.addEventListener('click', () => {
      skipClicked = true;
    });

    Object.defineProperty(prerollVideo, 'duration', { configurable: true, value: 15 });
    prerollVideo.muted = false;
    hoverPreview.muted = false;

    const settings = structuredClone(DEFAULT_SETTINGS);
    const blocker = createUniversalAdBlocker();

    // During pre-roll ad: mute, seek to end, click Skip — hover preview stays completely untouched!
    blocker.scan(doc, settings);
    expect(prerollVideo.muted).toBe(true);
    expect(prerollVideo.currentTime).toBeGreaterThanOrEqual(14.9);
    expect(skipClicked).toBe(true);
    expect(hoverPreview.muted).toBe(false);

    // Once pre-roll overlays disappear and real video plays: restore original unmuted audio!
    doc.getElementById('ad-badge')?.remove();
    doc.getElementById('ad-timer')?.remove();
    doc.getElementById('ad-cta')?.remove();
    skipBtn.remove();

    blocker.scan(doc, settings);
    expect(prerollVideo.muted).toBe(false);
    expect(prerollVideo.playbackRate).toBe(1);
  });

  it('hides SVG-badged ad grid tiles, small allowfullscreen ad iframes, full-width top banners, and handles localized loadedmetadata pre-rolls', () => {
    const parser = new DOMParser();
    const doc = parser.parseFromString(
      `<!doctype html><html><body>
        <div id="top-promo-banner">
          <a href="https://adsterra.com/promo" target="_blank">
            <img src="https://cdn.example/cyber-week.jpg" />
            <span>CYBER WEEK SALE TRY FOR FREE</span>
          </a>
        </div>
        <div id="grid">
          <li id="svg-ad-tile">
            <a href="/go/promo"><img src="https://cdn.site/creative.jpg" /></a>
            <svg><text>Ad</text></svg>
          </li>
          <li id="real-grid-video">
            <a href="/watch?v=1"><img src="https://cdn.site/thumb.jpg" /><span>18:30</span></a>
          </li>
        </div>
        <iframe id="small-ad-iframe" width="300" height="250" allowfullscreen></iframe>
        <iframe id="large-video-iframe" width="640" height="360" allowfullscreen></iframe>
        <div id="nl-player" class="video-player">
          <video id="nl-vid" controls></video>
          <span id="nl-badge">Advertentie</span>
          <span id="nl-timer">00:10</span>
          <button id="nl-skip" class="skip-ad" type="button">Overslaan</button>
        </div>
      </body></html>`,
      'text/html',
    );

    const topBanner = doc.getElementById('top-promo-banner')!;
    const svgAdTile = doc.getElementById('svg-ad-tile')!;
    const realGridVideo = doc.getElementById('real-grid-video')!;
    const smallIframe = doc.getElementById('small-ad-iframe')!;
    const largeIframe = doc.getElementById('large-video-iframe')!;
    const nlVid = doc.getElementById('nl-vid') as HTMLVideoElement;
    const nlSkip = doc.getElementById('nl-skip') as HTMLButtonElement;

    const makeRect = (w: number, h: number) =>
      ({ width: w, height: h, top: 0, left: 0, right: w, bottom: h, x: 0, y: 0, toJSON() {} }) as DOMRect;

    topBanner.getBoundingClientRect = () => makeRect(1280, 100);
    svgAdTile.getBoundingClientRect = () => makeRect(310, 210);
    realGridVideo.getBoundingClientRect = () => makeRect(310, 210);
    smallIframe.getBoundingClientRect = () => makeRect(300, 250);
    largeIframe.getBoundingClientRect = () => makeRect(640, 360);

    let skipClicks = 0;
    nlSkip.addEventListener('click', () => {
      skipClicks++;
    });

    // Initially duration is NaN (frame 0), then transitions to 10s on loadedmetadata!
    let currentDuration = Number.NaN;
    Object.defineProperty(nlVid, 'duration', {
      configurable: true,
      get: () => currentDuration,
    });
    nlVid.muted = false;

    const settings = structuredClone(DEFAULT_SETTINGS);
    const blocker = createUniversalAdBlocker();
    blocker.scan(doc, settings);

    expect(topBanner.style.display).toBe('none');
    expect(svgAdTile.style.display).toBe('none');
    expect(realGridVideo.style.display).not.toBe('none');
    expect(smallIframe.style.display).toBe('none');
    expect(largeIframe.style.display).not.toBe('none');
    expect(nlVid.muted).toBe(true);
    expect(skipClicks).toBeGreaterThanOrEqual(1);

    // Trigger loadedmetadata with finite 10s duration -> fast-forwards immediately without needing another scan!
    currentDuration = 10;
    nlVid.dispatchEvent(new Event('loadedmetadata'));
    expect(nlVid.currentTime).toBeGreaterThanOrEqual(9.9);
  });
});

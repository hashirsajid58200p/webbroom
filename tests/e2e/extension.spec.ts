import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';

const CURRENT_DIR = dirname(fileURLToPath(import.meta.url));
const EXTENSION_PATH = resolve(CURRENT_DIR, '..', '..', '.output', 'chrome-mv3');
const FIXTURES_DIR = resolve(CURRENT_DIR, 'fixtures');

let fixtureServer: Server;
let fixtureBaseUrl: string;
let userDataDir: string;
let context: BrowserContext;
let extensionId: string;

const TARGET_ROUTES: Record<string, string> = {
  'https://www.youtube.com/': '/youtube.html',
  'https://www.youtube.com/watch?v=trap1': '/redirect-trap.html',
  'https://www.google.com/search?q=mutation+observer': '/google.html',
  'https://www.reddit.com/r/programming/': '/reddit.html',
  'https://x.com/home': '/x.html',
  'https://www.instagram.com/': '/instagram.html',
  'https://www.facebook.com/': '/facebook.html',
  'https://www.linkedin.com/feed/': '/linkedin.html',
  'https://www.tiktok.com/foryou': '/tiktok.html',
  'https://stream-demo.example/watch/12': '/streaming-portal.html',
  'https://movies.example.test/': '/clickunder-portal.html',
  'https://catalog.example.test/?genre=action': '/clickunder-portal.html',
  'https://catalog.example.test/?genre=sci-fi': '/clickunder-portal.html',
  'https://news-portal-demo.example/story/1': '/anti-adblock-site.html',
};

function attachErrorCollector(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => {
    errors.push(`pageerror: ${err.message}`);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  return errors;
}

async function setAiSlopEnabled(enabled: boolean): Promise<void> {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`, {
    waitUntil: 'domcontentloaded',
  });
  const toggle = popup.getByTestId('toggle-ai-slop');
  const current = await toggle.getAttribute('aria-checked');
  if ((current === 'true') !== enabled) {
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', enabled ? 'true' : 'false');
  }
  await popup.close();
}

test.beforeAll(async () => {
  fixtureServer = createServer((req, res) => {
    const reqPath = (req.url ?? '/').split('?')[0] ?? '/';
    const safeName = reqPath.replace(/^\/+/, '');
    if (!/^[a-z0-9-]+\.html$/.test(safeName)) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const html = readFileSync(join(FIXTURES_DIR, safeName), 'utf-8');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });

  await new Promise<void>((resolveListen) => {
    fixtureServer.listen(0, '127.0.0.1', () => resolveListen());
  });
  const addr = fixtureServer.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind local fixture server');
  }
  fixtureBaseUrl = `http://127.0.0.1:${addr.port}`;

  userDataDir = mkdtempSync(join(tmpdir(), 'webbroom-e2e-'));
  context = await chromium.launchPersistentContext(userDataDir, {
    headless: false,
    args: [
      '--headless=new',
      `--disable-extensions-except=${EXTENSION_PATH}`,
      `--load-extension=${EXTENSION_PATH}`,
      '--no-sandbox',
    ],
  });

  await context.route('**/*', async (route) => {
    const url = route.request().url();
    const fixturePath = TARGET_ROUTES[url];
    if (fixturePath) {
      const resp = await fetch(`${fixtureBaseUrl}${fixturePath}`);
      const body = await resp.text();
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body,
      });
      return;
    }
    if (url.startsWith('chrome-extension://') || url.startsWith('http://127.0.0.1:')) {
      await route.continue();
      return;
    }
    await route.abort();
  });

  let [sw] = context.serviceWorkers();
  if (!sw) {
    sw = await context.waitForEvent('serviceworker', { timeout: 10_000 });
  }
  const swUrl = sw.url();
  const idMatch = /^chrome-extension:\/\/([^/]+)\//.exec(swUrl);
  if (!idMatch?.[1]) {
    throw new Error(`Unable to extract extension ID from service worker URL: ${swUrl}`);
  }
  extensionId = idMatch[1];
});

test.afterAll(async () => {
  await context?.close();
  fixtureServer?.close();
  if (userDataDir) {
    rmSync(userDataDir, { recursive: true, force: true });
  }
});

test('YouTube: hides Shorts/watched/Mixes/Playables by default; optional AI Slop collapses clickbait only when toggled ON', async () => {
  await setAiSlopEnabled(false);

  const page = await context.newPage();
  const errors = attachErrorCollector(page);

  await page.goto('https://www.youtube.com/', { waitUntil: 'domcontentloaded' });

  await expect(page.locator('#shorts-shelf')).toBeHidden();
  await expect(page.locator('#nav-shorts')).toBeHidden();
  await expect(page.locator('#playables-shelf')).toBeHidden();
  await expect(page.locator('#mix-card')).toBeHidden();
  await expect(page.locator('#card-watched')).toBeHidden();
  // AI Slop is optional & OFF by default -> clickbait stays untouched
  await expect(page.locator('#card-clickbait')).toBeVisible();
  await expect(page.locator('#card-clean')).toBeVisible();

  // Enable optional AI Slop Remover -> clickbait collapses live!
  await setAiSlopEnabled(true);
  await expect(page.locator('#card-clickbait')).toBeHidden();

  // Click "Show anyway" inside Shadow DOM collapse stub
  const showAnywayBtn = page.locator('[data-webbroom-ui="stub"] button[data-action="show"]').first();
  await expect(showAnywayBtn).toBeVisible();
  await showAnywayBtn.click();
  await expect(page.locator('#card-clickbait')).toBeVisible();

  await setAiSlopEnabled(false);
  expect(errors).toEqual([]);
  await page.close();
});

test('Google Search: hides AI Overview, Sponsored, Short videos, SEO spam farm; keeps MDN with Block site', async () => {
  const page = await context.newPage();
  const errors = attachErrorCollector(page);

  await page.goto('https://www.google.com/search?q=mutation+observer', {
    waitUntil: 'domcontentloaded',
  });

  await expect(page.locator('#ai-overview-block')).toBeHidden();
  await expect(page.locator('#tads')).toBeHidden();
  await expect(page.locator('#short-videos-block')).toBeHidden();
  await expect(page.locator('#spam-result')).toBeHidden();
  await expect(page.locator('#clean-result')).toBeVisible();
  await expect(
    page.locator('#clean-result [data-webbroom-ui="block-site"]'),
  ).toBeVisible();

  expect(errors).toEqual([]);
  await page.close();
});

test('Reddit & X: hide promoted/clutter always; optional AI Slop collapses slop & bot replies when enabled', async () => {
  await setAiSlopEnabled(true);

  const rdPage = await context.newPage();
  const rdErrors = attachErrorCollector(rdPage);
  await rdPage.goto('https://www.reddit.com/r/programming/', { waitUntil: 'domcontentloaded' });

  await expect(rdPage.locator('#sh-ad-1')).toBeHidden();
  await expect(rdPage.locator('#old-ad')).toBeHidden();
  await expect(rdPage.locator('#sh-slop-post')).toBeHidden();
  await expect(rdPage.locator('#sh-bot-comment')).toBeHidden();
  await expect(rdPage.locator('#sh-clean-post')).toBeVisible();

  const firstStubBtn = rdPage
    .locator('[data-webbroom-ui="stub"] button[data-action="show"]')
    .first();
  await firstStubBtn.click();
  await expect(rdPage.locator('#sh-slop-post')).toBeVisible();
  expect(rdErrors).toEqual([]);
  await rdPage.close();

  const xPage = await context.newPage();
  const xErrors = attachErrorCollector(xPage);
  await xPage.goto('https://x.com/home', { waitUntil: 'domcontentloaded' });

  await expect(xPage.locator('#sidebar-wtf')).toBeHidden();
  await expect(xPage.locator('#sidebar-trending')).toBeHidden();
  await expect(xPage.locator('#cell-ad')).toBeHidden();
  await expect(xPage.locator('#tweet-slop')).toBeHidden();
  await expect(xPage.locator('#tweet-reply-bot')).toBeHidden();
  await expect(xPage.locator('#tweet-clean')).toBeVisible();
  expect(xErrors).toEqual([]);
  await xPage.close();

  await setAiSlopEnabled(false);
});

test('Instagram, Facebook, LinkedIn & TikTok: clean Reels, Sponsored, Suggested, LIVE & promo nags', async () => {
  const igPage = await context.newPage();
  const igErrors = attachErrorCollector(igPage);
  await igPage.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded' });
  await expect(igPage.locator('#ig-nav-reels')).toBeHidden();
  await expect(igPage.locator('#ig-sponsored-post')).toBeHidden();
  await expect(igPage.locator('#ig-reel-post')).toBeHidden();
  await expect(igPage.locator('#ig-clean-post')).toBeVisible();
  expect(igErrors).toEqual([]);
  await igPage.close();

  const fbPage = await context.newPage();
  const fbErrors = attachErrorCollector(fbPage);
  await fbPage.goto('https://www.facebook.com/', { waitUntil: 'domcontentloaded' });
  await expect(fbPage.locator('#fb-reels-shelf')).toBeHidden();
  await expect(fbPage.locator('#fb-sponsored-unit')).toBeHidden();
  await expect(fbPage.locator('#fb-pymk-unit')).toBeHidden();
  await expect(fbPage.locator('#fb-clean-unit')).toBeVisible();
  expect(fbErrors).toEqual([]);
  await fbPage.close();

  const liPage = await context.newPage();
  const liErrors = attachErrorCollector(liPage);
  await liPage.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded' });
  await expect(liPage.locator('#li-news-module')).toBeHidden();
  await expect(liPage.locator('#li-promoted')).toBeHidden();
  await expect(liPage.locator('#li-suggested')).toBeHidden();
  await expect(liPage.locator('#li-clean')).toBeVisible();
  expect(liErrors).toEqual([]);
  await liPage.close();

  const ttPage = await context.newPage();
  const ttErrors = attachErrorCollector(ttPage);
  await ttPage.goto('https://www.tiktok.com/foryou', { waitUntil: 'domcontentloaded' });
  await expect(ttPage.locator('#tt-promo-nag')).toBeHidden();
  await expect(ttPage.locator('#tt-sponsored')).toBeHidden();
  await expect(ttPage.locator('#tt-live')).toBeHidden();
  await expect(ttPage.locator('#tt-clean')).toBeVisible();
  expect(ttErrors).toEqual([]);
  await ttPage.close();
});

test('Video Streaming Portal: universal AdBlocker & Anti-Redirect Shield work out-of-the-box', async () => {
  const page = await context.newPage();
  const errors = attachErrorCollector(page);
  let unexpectedPopupOpened = false;
  context.on('page', (p) => {
    if (p !== page) unexpectedPopupOpened = true;
  });

  await page.goto('https://stream-demo.example/watch/12', {
    waitUntil: 'domcontentloaded',
  });

  // 1. Cosmetic ads, ad iframe, sticky banner, obfuscated Stake banner & anti-adblock modal all hidden automatically
  await expect(page.locator('#top-adsense')).toBeHidden();
  await expect(page.locator('#adsterra-frame')).toBeHidden();
  await expect(page.locator('#sticky-bottom-ad')).toBeHidden();
  await expect(page.locator('#x9k-bar')).toBeHidden();
  await expect(page.locator('#anti-adblock-wall')).toBeHidden();

  // 2. Body scroll unlocked & video player + title intact
  await expect(page.locator('body')).toHaveCSS('overflow', 'auto');
  await expect(page.locator('#stream-player')).toBeVisible();
  await expect(page.locator('#episode-title')).toBeVisible();

  // 3. Invisible overlay neutralized & click-hijack popunders (including timeline fresh-iframe escape) blocked with zero tabs opened
  await expect(page.locator('#invisible-trap')).toHaveCSS('pointer-events', 'none');
  await page.locator('#stream-player').click({ force: true });
  await expect(page.locator('#webbroom-redirect-toast')).toBeVisible();
  await page.locator('#video-timeline').click();
  await expect(page.locator('#webbroom-redirect-toast')).toBeVisible();
  expect(unexpectedPopupOpened).toBe(false);

  expect(errors).toEqual([]);
  await page.close();
});

test('Anti-Redirect Shield on YouTube trap: neutralizes overlay, blocks video/text hijacks & unwraps links', async () => {
  const page = await context.newPage();
  const errors = attachErrorCollector(page);
  let unexpectedPopupOpened = false;
  context.on('page', (p) => {
    if (p !== page) unexpectedPopupOpened = true;
  });

  await page.goto('https://www.youtube.com/watch?v=trap1', {
    waitUntil: 'domcontentloaded',
  });

  await expect(page.locator('#invisible-trap')).toHaveCSS('pointer-events', 'none');
  await expect(page.locator('#wrapped-link')).toHaveAttribute(
    'href',
    'https://developer.mozilla.org/en-US/',
  );

  await page.locator('#main-video').click({ force: true });
  await expect(page.locator('#webbroom-redirect-toast')).toBeVisible();
  expect(unexpectedPopupOpened).toBe(false);

  await page.locator('#article-text').click();
  await expect(page.locator('#webbroom-redirect-toast')).toBeVisible();
  expect(unexpectedPopupOpened).toBe(false);

  expect(errors).toEqual([]);
  await page.close();
});

test('First-click clickunder hijack: blocks popunder & lands directly on target card on 1st click', async () => {
  const page = await context.newPage();
  const errors = attachErrorCollector(page);
  const openedUrls: string[] = [];

  await page.goto('https://movies.example.test/', { waitUntil: 'domcontentloaded' });

  // Hover + click featured card ONCE -> must block clickunder and rescue navigation directly to catalog.example.test/?genre=action
  const popupPromise = context.waitForEvent('page', { timeout: 5000 });
  await page.locator('#featured-card').hover();
  await page.locator('#featured-card').click();

  const newTab = await popupPromise;
  await newTab.waitForLoadState('domcontentloaded');
  openedUrls.push(newTab.url());

  expect(openedUrls.some((u) => u.includes('1xlite-368592.top'))).toBe(false);
  expect(newTab.url()).toBe('https://catalog.example.test/?genre=action');
  await expect(page.locator('#webbroom-redirect-toast')).toBeVisible();
  await newTab.close();

  // Test mousedown href-swap card -> must restore original href and land on catalog.example.test/?genre=sci-fi
  const swapPopupPromise = context.waitForEvent('page', { timeout: 5000 });
  await page.locator('#swap-card').hover();
  await page.locator('#swap-card').click();
  const swapTab = await swapPopupPromise;
  await swapTab.waitForLoadState('domcontentloaded');
  expect(swapTab.url()).toBe('https://catalog.example.test/?genre=sci-fi');
  await swapTab.close();

  expect(errors).toEqual([]);
  await page.close();
});

test('Anti-Adblock Bypasser: stealth bait immunity, fetch+XHR defusal, image+text wall bypass & first-party IAB ad hiding', async () => {
  const page = await context.newPage();
  const errors = attachErrorCollector(page);

  await page.goto('https://news-portal-demo.example/story/1', {
    waitUntil: 'domcontentloaded',
  });

  await expect(page.locator('#can-run-ads')).toHaveText('true');
  await expect(page.locator('#bait-status')).toHaveText('passed');
  await expect(page.locator('#xhr-status')).toHaveText('passed');
  await expect(page.locator('#empty-ad-bait')).toBeVisible();
  await expect(page.locator('#show-ads-status')).toHaveText('passed');
  await expect(page.locator('#img-bait-status')).toHaveText('passed');
  await expect(page.locator('#stealth-fingerprint')).toHaveText('clean');
  await expect(page.locator('#fetch-wall')).toBeHidden();
  await expect(page.locator('#fc-wall')).toBeHidden();
  await expect(page.locator('#adblocker-popup')).toBeHidden();
  await expect(page.locator('#overlay')).toBeHidden();
  await expect(page.locator('#fp-sidebar-wrap')).toBeHidden();
  await expect(page.locator('#fp-under-wrap')).toBeHidden();
  await expect(page.locator('#article-content')).toHaveCSS('filter', 'none');
  await expect(page.locator('body')).toHaveCSS('overflow', 'auto');

  expect(errors).toEqual([]);
  await page.close();
});

test('Context-first Popup UX & Options Slop Tester: active hero card, no static 6-grid, live pause/resume', async () => {
  const ytPage = await context.newPage();
  const ytErrors = attachErrorCollector(ytPage);
  await ytPage.goto('https://www.youtube.com/', { waitUntil: 'domcontentloaded' });
  await expect(ytPage.locator('#shorts-shelf')).toBeHidden();

  // 1. Options Platforms Icon Card Grid (17 clickable cards -> focused detail view -> back) + Slop Tester
  const optionsPage = await context.newPage();
  const optErrors = attachErrorCollector(optionsPage);
  await optionsPage.goto(`chrome-extension://${extensionId}/options.html`, {
    waitUntil: 'domcontentloaded',
  });

  await expect(optionsPage.locator('[data-testid^="platform-card-"]')).toHaveCount(17);
  await optionsPage.getByTestId('platform-card-youtube').click();
  await expect(optionsPage.getByTestId('platform-detail-youtube')).toBeVisible();
  await optionsPage.getByTestId('platforms-back-btn').click();
  await expect(optionsPage.locator('[data-testid^="platform-card-"]')).toHaveCount(17);

  await optionsPage.getByTestId('tab-tester').click();
  await expect(optionsPage.getByTestId('slop-tester-verdict')).toHaveText('SLOP');
  await optionsPage.getByRole('button', { name: 'Human Technical' }).click();
  await expect(optionsPage.getByTestId('slop-tester-verdict')).toHaveText('CLEAN');

  await optionsPage.getByTestId('tab-sensitivity').click();
  await optionsPage.getByRole('radio', { name: /Strict/i }).click();
  await optionsPage.reload({ waitUntil: 'domcontentloaded' });
  await optionsPage.getByTestId('tab-sensitivity').click();
  await expect(optionsPage.getByRole('radio', { name: /Strict/i })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await optionsPage.getByRole('radio', { name: /Balanced/i }).click();

  // 2. Popup UX verification: hero card visible, NO legacy 6-platform grid, Pause/Resume updates live YouTube tab
  const popupPage = await context.newPage();
  const popupErrors = attachErrorCollector(popupPage);
  await popupPage.goto(`chrome-extension://${extensionId}/popup.html`, {
    waitUntil: 'domcontentloaded',
  });

  await expect(popupPage.getByTestId('active-site-hero')).toBeVisible();
  await expect(popupPage.locator('[data-testid^="site-pill-"]')).toHaveCount(0);
  await expect(popupPage.getByTestId('toggle-ai-slop')).toHaveAttribute('aria-checked', 'false');
  await expect(popupPage.getByTestId('link-patreon')).toHaveAttribute(
    'href',
    'https://www.patreon.com/c/HashirSajid',
  );
  await expect(popupPage.getByTestId('link-x')).toHaveAttribute('href', 'https://x.com/hs58200p');
  await expect(popupPage.getByTestId('link-discord')).toHaveAttribute(
    'href',
    'https://discord.com/users/1348037205976940547',
  );
  await expect(popupPage.getByTestId('link-github')).toHaveAttribute(
    'href',
    'https://github.com/hashirsajid58200p',
  );

  await popupPage.getByTestId('pause-15m-btn').click();
  await expect(popupPage.getByTestId('resume-btn')).toBeVisible();
  await expect(ytPage.locator('#shorts-shelf')).toBeVisible();

  await popupPage.getByTestId('resume-btn').click();
  await expect(popupPage.getByTestId('pause-15m-btn')).toBeVisible();
  await expect(ytPage.locator('#shorts-shelf')).toBeHidden();

  expect(ytErrors).toEqual([]);
  expect(optErrors).toEqual([]);
  expect(popupErrors).toEqual([]);

  await popupPage.close();
  await optionsPage.close();
  await ytPage.close();
});

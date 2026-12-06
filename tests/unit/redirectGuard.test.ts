import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  isKnownClickunderUrl,
  isSuspiciousOverlay,
  shouldBlockFormSubmit,
  shouldBlockPopupOpen,
  shouldBlockProgrammaticAnchorClick,
  unwrapRedirectUrl,
} from '@/core/redirectGuard';

describe('redirectGuard', () => {
  const now = 1_700_000_000_000;

  it('blocks cross-origin popunder triggered by clicking on video or div content', () => {
    const res = shouldBlockPopupOpen({
      targetUrl: 'https://popads.net/promo?id=99',
      currentUrl: 'https://movies.example/watch/123',
      now,
      lastClick: {
        timestamp: now - 50,
        wasAnchorClick: false,
        anchorHref: null,
        targetTag: 'VIDEO',
        wasTransparentOverlay: false,
      },
    });
    expect(res.block).toBe(true);
    expect(res.targetHost).toBe('popads.net');
  });

  it('blocks detached synthetic anchor click redirects to external domains', () => {
    const res = shouldBlockPopupOpen({
      targetUrl: 'https://clickadu.com/offer',
      currentUrl: 'https://stream.example/ep1',
      now,
      lastClick: {
        timestamp: now - 10,
        wasAnchorClick: true,
        anchorHref: 'https://stream.example/ep1',
        targetTag: 'A',
        wasTransparentOverlay: false,
      },
      isSyntheticDetachedAnchor: true,
    });
    expect(res.block).toBe(true);
    expect(res.reason).toContain('hidden script redirect');
  });

  it('blocks unsolicited popups without a recent user gesture', () => {
    const res = shouldBlockPopupOpen({
      targetUrl: 'https://spam-casino.example/win',
      currentUrl: 'https://article.example/post',
      now,
      lastClick: null,
    });
    expect(res.block).toBe(true);
  });

  it('allows explicit real anchor clicks, same-site navigation, OAuth logins, and trusted sites', () => {
    // Explicit link click to matching external host
    expect(
      shouldBlockPopupOpen({
        targetUrl: 'https://developer.mozilla.org/en-US/',
        currentUrl: 'https://blog.example/post',
        now,
        lastClick: {
          timestamp: now - 30,
          wasAnchorClick: true,
          anchorHref: 'https://developer.mozilla.org/en-US/docs/Web',
          targetTag: 'A',
          wasTransparentOverlay: false,
        },
      }).block,
    ).toBe(false);

    // OAuth login popup
    expect(
      shouldBlockPopupOpen({
        targetUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
        currentUrl: 'https://app.example/login',
        now,
        lastClick: {
          timestamp: now - 20,
          wasAnchorClick: false,
          anchorHref: null,
          targetTag: 'BUTTON',
          wasTransparentOverlay: false,
        },
      }).block,
    ).toBe(false);

    // Same-site navigation
    expect(
      shouldBlockPopupOpen({
        targetUrl: 'https://docs.example.com/help',
        currentUrl: 'https://www.example.com/app',
        now,
        lastClick: {
          timestamp: now - 20,
          wasAnchorClick: false,
          anchorHref: null,
          targetTag: 'BUTTON',
          wasTransparentOverlay: false,
        },
      }).block,
    ).toBe(false);

    // Trusted site
    expect(
      shouldBlockPopupOpen({
        targetUrl: 'https://external.example/open',
        currentUrl: 'https://trusted-app.example/page',
        now,
        lastClick: null,
        trustedSites: ['trusted-app.example'],
      }).block,
    ).toBe(false);
  });

  it('identifies invisible full-screen click-jack overlays without flagging real modals', () => {
    expect(
      isSuspiciousOverlay({
        position: 'fixed',
        zIndex: 999999,
        opacity: 0,
        backgroundColor: 'rgba(0, 0, 0, 0)',
        width: 1280,
        height: 720,
        viewportWidth: 1280,
        viewportHeight: 720,
        textLength: 0,
        hasMediaOrControls: false,
        coversMediaElement: true,
      }),
    ).toBe(true);

    // Real visible modal dialog must NOT be flagged
    expect(
      isSuspiciousOverlay({
        position: 'fixed',
        zIndex: 1000,
        opacity: 1,
        backgroundColor: 'rgb(20, 20, 24)',
        width: 500,
        height: 400,
        viewportWidth: 1280,
        viewportHeight: 720,
        textLength: 120,
        hasMediaOrControls: true,
        coversMediaElement: false,
      }),
    ).toBe(false);
  });

  it('unwraps known redirect wrapper URLs cleanly', () => {
    expect(
      unwrapRedirectUrl(
        'https://l.facebook.com/l.php?u=https%3A%2F%2Fexample.com%2Farticle%3Fid%3D7&h=abc',
      ),
    ).toBe('https://example.com/article?id=7');

    expect(
      unwrapRedirectUrl('https://www.google.com/url?q=https%3A%2F%2Fmdn.io%2Fdom&sa=t'),
    ).toBe('https://mdn.io/dom');

    expect(
      unwrapRedirectUrl('https://spam.example/out?url=https%3A%2F%2Freal-dest.org%2Fpage'),
    ).toBe('https://real-dest.org/page');

    expect(unwrapRedirectUrl('https://developer.mozilla.org/en-US/')).toBeNull();
  });

  it('blocks connected programmatic anchor clicks, hidden form submits, about:blank shells, and rotating clickunder URLs', () => {
    expect(
      isKnownClickunderUrl(
        'https://1xlite-368592.top/en?tag=d_34142m_16303c_registration_clickunder',
      ),
    ).toBe(true);
    expect(isKnownClickunderUrl('https://cads.adsboosters.xyz/loader.js')).toBe(true);
    expect(isKnownClickunderUrl('https://catalog.example.test/?genre=action')).toBe(false);

    // Connected temporary anchor appended to body during a click on catalog.example.test
    const connectedRes = shouldBlockProgrammaticAnchorClick({
      targetUrl: 'https://1xlite-368592.top/en?tag=d_34142m_clickunder',
      targetAttr: '_blank',
      isConnected: true,
      currentUrl: 'https://movies.example.test/',
      now,
      lastClick: {
        timestamp: now - 15,
        wasAnchorClick: true,
        anchorHref: 'https://catalog.example.test/?genre=action',
        targetTag: 'A',
        wasTransparentOverlay: false,
      },
    });
    expect(connectedRes.block).toBe(true);

    // Connected programmatic anchor to random external domain that doesn't match clicked anchor
    const mismatchRes = shouldBlockProgrammaticAnchorClick({
      targetUrl: 'https://random-promo-redirect.example/offer',
      targetAttr: '_blank',
      isConnected: true,
      currentUrl: 'https://movies.example.test/',
      now,
      lastClick: {
        timestamp: now - 15,
        wasAnchorClick: true,
        anchorHref: 'https://catalog.example.test/?genre=action',
        targetTag: 'A',
        wasTransparentOverlay: false,
      },
    });
    expect(mismatchRes.block).toBe(true);

    // about:blank popunder shell blocked even during an anchor click
    const blankRes = shouldBlockPopupOpen({
      targetUrl: '',
      currentUrl: 'https://movies.example.test/',
      now,
      lastClick: {
        timestamp: now - 10,
        wasAnchorClick: true,
        anchorHref: 'https://catalog.example.test/?genre=action',
        targetTag: 'A',
        wasTransparentOverlay: false,
      },
    });
    expect(blankRes.block).toBe(true);

    // Hidden <form target="_blank">.submit() popunder blocked
    const formRes = shouldBlockFormSubmit({
      actionUrl: 'https://1xlite-368592.top/en?tag=clickunder',
      targetAttr: '_blank',
      currentUrl: 'https://movies.example.test/',
      now,
      lastClick: null,
      wasSubmitControlInForm: false,
    });
    expect(formRes.block).toBe(true);

    // First-party `/adclick` & `/www/delivery/` ad-redirect popups blocked BEFORE same-site exemption
    const adClickPopup = shouldBlockPopupOpen({
      targetUrl: 'https://video.example.test/adclick?zone=42',
      currentUrl: 'https://video.example.test/watch?v=abc',
      now,
      lastClick: {
        timestamp: now - 10,
        wasAnchorClick: true,
        anchorHref: 'https://video.example.test/watch?v=abc',
        targetTag: 'A',
        wasTransparentOverlay: false,
      },
    });
    expect(adClickPopup.block).toBe(true);

    const deliveryPopup = shouldBlockPopupOpen({
      targetUrl: 'https://video.example.test/www/delivery/ck.php?id=987',
      currentUrl: 'https://video.example.test/',
      now,
      lastClick: null,
    });
    expect(deliveryPopup.block).toBe(true);

    // Same-site video-player click-hijack interstitial blocked
    const videoInterstitial = shouldBlockPopupOpen({
      targetUrl: 'https://video.example.test/interstitial',
      currentUrl: 'https://video.example.test/watch?v=abc',
      now,
      lastClick: {
        timestamp: now - 20,
        wasAnchorClick: false,
        anchorHref: null,
        targetTag: 'VIDEO',
        wasTransparentOverlay: false,
      },
    });
    expect(videoInterstitial.block).toBe(true);
  });

  it('validates compiled static DNR JSON rulesets have unique IDs and valid schemas', () => {
    const rulesDir = resolve(__dirname, '..', '..', 'public', 'rules');
    type DnrRule = {
      id: number;
      action: { type: string; redirect?: { extensionPath?: string } };
      condition: { urlFilter?: string; regexFilter?: string; resourceTypes?: string[] };
    };
    const ads = JSON.parse(readFileSync(resolve(rulesDir, 'ads-trackers.json'), 'utf-8')) as DnrRule[];
    const popunders = JSON.parse(
      readFileSync(resolve(rulesDir, 'popunder-redirects.json'), 'utf-8'),
    ) as DnrRule[];
    const annoyances = JSON.parse(
      readFileSync(resolve(rulesDir, 'annoyances-streaming.json'), 'utf-8'),
    ) as DnrRule[];

    expect(ads.length).toBeGreaterThanOrEqual(200);
    expect(popunders.length).toBeGreaterThanOrEqual(150);
    expect(annoyances.length).toBeGreaterThanOrEqual(50);

    const seenIds = new Set<number>();
    for (const rule of [...ads, ...popunders, ...annoyances]) {
      expect(Number.isInteger(rule.id) && rule.id > 0).toBe(true);
      expect(seenIds.has(rule.id)).toBe(false);
      seenIds.add(rule.id);
      expect(['block', 'redirect']).toContain(rule.action.type);
      if (rule.action.type === 'redirect') {
        expect(rule.action.redirect?.extensionPath?.startsWith('/noop/')).toBe(true);
      }
      expect(typeof (rule.condition.urlFilter ?? rule.condition.regexFilter)).toBe('string');
      expect(Array.isArray(rule.condition.resourceTypes)).toBe(true);
    }
  });
});

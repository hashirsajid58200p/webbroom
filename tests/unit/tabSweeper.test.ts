import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@/core/storage';
import { evaluateChildTabForSweep } from '@/core/tabSweeper';

describe('tabSweeper', () => {
  const settings = structuredClone(DEFAULT_SETTINGS);

  it('never closes manually opened New Tabs (no openerTabId)', () => {
    const res = evaluateChildTabForSweep({
      openerTabId: undefined,
      url: 'about:blank',
      status: 'complete',
      elapsedMs: 1000,
      settings,
    });
    expect(res.close).toBe(false);
  });

  it('never closes legitimate external target=_blank tabs', () => {
    const res = evaluateChildTabForSweep({
      openerTabId: 7,
      openerUrl: 'https://movies.example.test/',
      url: 'https://catalog.example.test/?genre=action',
      status: 'loading',
      elapsedMs: 200,
      settings,
    });
    expect(res.close).toBe(false);
  });

  it('instantly closes child tabs resolving to clickunder / rotating popunder URLs', () => {
    const res = evaluateChildTabForSweep({
      openerTabId: 7,
      openerUrl: 'https://movies.example.test/',
      pendingUrl: 'https://1xlite-368592.top/en?tag=d_34142m_clickunder',
      status: 'loading',
      elapsedMs: 10,
      settings,
    });
    expect(res.close).toBe(true);
    expect(res.reason).toContain('clickunder');
  });

  it('never closes a slow-loading real site in Firefox that temporarily shows about:blank while status is loading', () => {
    const resLoading = evaluateChildTabForSweep({
      openerTabId: 7,
      openerUrl: 'https://movies.example.test/',
      url: 'about:blank',
      status: 'loading',
      elapsedMs: 1200,
      settings,
    });
    expect(resLoading.close).toBe(false);
  });

  it('auto-closes orphaned about:blank ghost tabs after grace period once status is complete', () => {
    // Freshly allocated tab at 50ms must NOT be closed prematurely
    const resEarly = evaluateChildTabForSweep({
      openerTabId: 12,
      openerUrl: 'https://streamhub.example.test/watch/177335',
      url: 'about:blank',
      status: 'complete',
      elapsedMs: 50,
      settings,
    });
    expect(resEarly.close).toBe(false);

    // Still dead at about:blank after grace window -> close it!
    const resTimedOut = evaluateChildTabForSweep({
      openerTabId: 12,
      openerUrl: 'https://streamhub.example.test/watch/177335',
      url: 'about:blank',
      status: 'complete',
      elapsedMs: 500,
      settings,
    });
    expect(resTimedOut.close).toBe(true);
  });

  it('skips trusted sites, allowlisted sites, and internal browser pages', () => {
    const trustedSettings = structuredClone(DEFAULT_SETTINGS);
    trustedSettings.antiRedirect.trustedSites = ['trusted-app.example'];

    expect(
      evaluateChildTabForSweep({
        openerTabId: 3,
        openerUrl: 'https://trusted-app.example/dashboard',
        url: 'about:blank',
        status: 'complete',
        elapsedMs: 500,
        settings: trustedSettings,
      }).close,
    ).toBe(false);

    expect(
      evaluateChildTabForSweep({
        openerTabId: 1,
        openerUrl: 'about:debugging#/runtime/this-firefox',
        url: 'about:blank',
        status: 'complete',
        elapsedMs: 500,
        settings,
      }).close,
    ).toBe(false);
  });
});

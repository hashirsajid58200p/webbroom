import { isFilteringPaused, normalizeHostname } from './storage';
import type { WebBroomSettings } from './types';

export const RULESET_ADS_TRACKERS = 'ads_trackers';
export const RULESET_POPUNDER_REDIRECTS = 'popunder_redirects';
export const RULESET_ANNOYANCES_STREAMING = 'annoyances_streaming';

const ALLOWLIST_RULE_ID_BASE = 50_000;
const MAX_ALLOWLIST_RULES = 999;

let syncChain: Promise<void> = Promise.resolve();

/**
 * Syncs static MV3 declarativeNetRequest rulesets & per-site allowlist dynamic rules
 * with current WebBroom settings and pause state. Serialized to prevent concurrent ID collisions.
 */
export function syncDnrRules(settings: WebBroomSettings): Promise<void> {
  const run = syncChain.then(
    () => performSyncDnrRules(settings),
    () => performSyncDnrRules(settings),
  );
  syncChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function performSyncDnrRules(settings: WebBroomSettings): Promise<void> {
  if (!browser.declarativeNetRequest) return;

  const active = !isFilteringPaused(settings) && settings.adBlock.enabled;
  const enableRulesetIds: string[] = [];
  const disableRulesetIds: string[] = [];

  if (active && settings.adBlock.blockAdsTrackers) {
    enableRulesetIds.push(RULESET_ADS_TRACKERS);
  } else {
    disableRulesetIds.push(RULESET_ADS_TRACKERS);
  }

  if (active && settings.adBlock.blockPopunderNetworks) {
    enableRulesetIds.push(RULESET_POPUNDER_REDIRECTS);
  } else {
    disableRulesetIds.push(RULESET_POPUNDER_REDIRECTS);
  }

  if (active && settings.adBlock.blockAnnoyances) {
    enableRulesetIds.push(RULESET_ANNOYANCES_STREAMING);
  } else {
    disableRulesetIds.push(RULESET_ANNOYANCES_STREAMING);
  }

  try {
    await browser.declarativeNetRequest.updateEnabledRulesets({
      enableRulesetIds,
      disableRulesetIds,
    });
  } catch (err) {
    console.error('[WebBroom] Failed to update DNR rulesets:', err);
  }

  // Sync per-site ad-block allowlist via dynamic allowAllRequests rules
  try {
    const existing = await browser.declarativeNetRequest.getDynamicRules();
    const removeRuleIds = existing
      .filter(
        (r) =>
          r.id >= ALLOWLIST_RULE_ID_BASE && r.id <= ALLOWLIST_RULE_ID_BASE + MAX_ALLOWLIST_RULES,
      )
      .map((r) => r.id);

    const sites = Array.from(
      new Set(
        settings.adBlock.allowlistedSites
          .map((s) => normalizeHostname(s))
          .filter((host) => host.length > 0 && host.includes('.')),
      ),
    ).slice(0, MAX_ALLOWLIST_RULES);

    const addRules = sites.map((domain, idx) => ({
      id: ALLOWLIST_RULE_ID_BASE + idx + 1,
      priority: 100,
      action: { type: 'allowAllRequests' as const },
      condition: {
        requestDomains: [domain],
        resourceTypes: ['main_frame' as const, 'sub_frame' as const],
      },
    }));

    await browser.declarativeNetRequest.updateDynamicRules({
      removeRuleIds,
      addRules,
    });
  } catch (err) {
    console.error('[WebBroom] Failed to sync DNR allowlist rules:', err);
  }
}

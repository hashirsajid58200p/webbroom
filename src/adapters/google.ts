import {
  applyRootGates,
  hideElementCleanly,
  restoreElement,
} from '@/core/domEngine';
import {
  compileEffectiveGoogleRules,
  extractHostname,
  matchDomainRules,
} from '@/core/domainFilter';
import { createEmptyCounts, isFilteringPaused } from '@/core/storage';
import type { WebBroomSettings } from '@/core/types';
import type { AdapterCallbacks, AdapterScanResult, SiteAdapter } from './types';

export const GOOGLE_PREPAINT_CSS = `
html[data-webbroom-google-aio="1"] [data-attrid*="ai_overview"],
html[data-webbroom-google-aio="1"] [data-mcpr],
html[data-webbroom-google-aio="1"] .M8OgIe:has([data-attrid*="ai_overview"]) {
  display: none !important;
}

html[data-webbroom-google-ads="1"] #tads,
html[data-webbroom-google-ads="1"] #bottomads,
html[data-webbroom-google-ads="1"] [data-text-ad] {
  display: none !important;
}

.webbroom-google-block-btn {
  appearance: none;
  border: 1px solid rgba(128, 128, 140, 0.28);
  background: transparent;
  color: inherit;
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  font-size: 11px;
  font-weight: 500;
  padding: 1px 7px;
  margin-left: 8px;
  border-radius: 4px;
  cursor: pointer;
  opacity: 0.68;
  vertical-align: middle;
  transition: opacity 120ms ease, border-color 120ms ease, color 120ms ease;
}
.webbroom-google-block-btn:hover,
.webbroom-google-block-btn:focus-visible {
  opacity: 1;
  border-color: #22C55E;
  outline: none;
}
`;

const ROOT_CONTAINERS = new Set(['rso', 'rcnt', 'center_col', 'search', 'main', 'cnt']);

/**
 * Walks up to the outermost individual SERP block inside `#rso`/`#center_col`/`#search`
 * so hiding it leaves zero empty vertical whitespace gaps.
 */
function findOuterSerpBlock(node: HTMLElement): HTMLElement {
  let current: HTMLElement = node;
  while (current.parentElement) {
    const parent = current.parentElement;
    if (
      parent.tagName === 'BODY' ||
      parent.tagName === 'MAIN' ||
      ROOT_CONTAINERS.has(parent.id) ||
      parent.getAttribute('role') === 'main'
    ) {
      return current;
    }
    if (current.hasAttribute('data-webbroom-serp-block') || current.classList.contains('MjjYud')) {
      return current;
    }
    current = parent;
  }
  return current;
}

function findBlockByHeading(doc: Document, matcher: RegExp): HTMLElement[] {
  const results = new Set<HTMLElement>();
  const headings = doc.querySelectorAll<HTMLElement>(
    'h1, h2, h3, [role="heading"], [aria-level], [data-attrid*="ai_overview"]',
  );
  for (const el of headings) {
    const isAttrMatch = (el.getAttribute('data-attrid') ?? '').toLowerCase().includes('ai_overview');
    const text = (el.textContent ?? '').trim();
    if (isAttrMatch || matcher.test(text)) {
      const block = findOuterSerpBlock(el);
      if (block.id && ROOT_CONTAINERS.has(block.id)) continue;
      results.add(block);
    }
  }
  return Array.from(results);
}

export function createGoogleAdapter(callbacks: AdapterCallbacks = {}): SiteAdapter {
  const hiddenElements = new Set<HTMLElement>();

  const trackHide = (el: HTMLElement, reason: string, category: string) => {
    hideElementCleanly(el, reason, category);
    hiddenElements.add(el);
  };

  const reset = (doc: Document) => {
    for (const el of hiddenElements) {
      restoreElement(el);
    }
    hiddenElements.clear();
    doc.querySelectorAll('[data-webbroom-ui="block-site"]').forEach((n) => n.remove());
  };

  const syncGates = (doc: Document, settings: WebBroomSettings) => {
    const active = !isFilteringPaused(settings) && settings.sites.google.enabled;
    applyRootGates(doc, {
      'data-webbroom-google-aio': active && settings.sites.google.hideAiOverview,
      'data-webbroom-google-ads': active && settings.sites.google.hideSponsored,
    });
  };

  const scan = (doc: Document, settings: WebBroomSettings): AdapterScanResult => {
    syncGates(doc, settings);
    const counts = createEmptyCounts();
    const g = settings.sites.google;

    if (isFilteringPaused(settings) || !g.enabled) {
      reset(doc);
      return { counts, total: 0 };
    }

    const handledInPass = new Set<HTMLElement>();

    // 1. AI Overview blocks
    const aiBlocks = findBlockByHeading(
      doc,
      /^(?:ai overview|ai-generated overview|generative ai)$/i,
    );
    for (const block of aiBlocks) {
      if (g.hideAiOverview) {
        trackHide(block, 'Google AI Overview', 'aiOverview');
        handledInPass.add(block);
        counts.aiOverview++;
      } else if (hiddenElements.has(block)) {
        restoreElement(block);
        hiddenElements.delete(block);
      }
    }

    // 2. Sponsored blocks
    const sponsoredNodes = new Set<HTMLElement>(
      Array.from(doc.querySelectorAll<HTMLElement>('#tads, #bottomads, [data-text-ad]')),
    );
    for (const label of doc.querySelectorAll<HTMLElement>('span, div')) {
      if (label.children.length === 0 && /^sponsored$/i.test((label.textContent ?? '').trim())) {
        const outer = findOuterSerpBlock(label);
        if (!ROOT_CONTAINERS.has(outer.id)) {
          sponsoredNodes.add(outer);
        }
      }
    }
    for (const ad of sponsoredNodes) {
      if (handledInPass.has(ad)) continue;
      if (g.hideSponsored) {
        trackHide(ad, 'Sponsored result', 'ads');
        handledInPass.add(ad);
        counts.ads++;
      } else if (hiddenElements.has(ad)) {
        restoreElement(ad);
        hiddenElements.delete(ad);
      }
    }

    // 3. SERP Clutter shelves: People also ask, Discussions and forums, Short videos
    const clutterSpecs: Array<{
      enabled: boolean;
      matcher: RegExp;
      reason: string;
      category: 'ads' | 'shorts';
    }> = [
      {
        enabled: g.hidePeopleAlsoAsk,
        matcher: /^people also ask$/i,
        reason: 'People also ask',
        category: 'ads',
      },
      {
        enabled: g.hideDiscussions,
        matcher: /^discussions and forums$/i,
        reason: 'Discussions and forums',
        category: 'ads',
      },
      {
        enabled: g.hideShortVideos,
        matcher: /^short videos$/i,
        reason: 'Short videos',
        category: 'shorts',
      },
    ];

    for (const spec of clutterSpecs) {
      const blocks = findBlockByHeading(doc, spec.matcher);
      for (const block of blocks) {
        if (handledInPass.has(block)) continue;
        if (spec.enabled) {
          trackHide(block, spec.reason, spec.category);
          handledInPass.add(block);
          counts[spec.category]++;
        } else if (hiddenElements.has(block)) {
          restoreElement(block);
          hiddenElements.delete(block);
        }
      }
    }

    // 4. Organic search results: uBlacklist / starter spam filter + inline "Block site"
    const rules = compileEffectiveGoogleRules(g.blockedDomains, g.useStarterSpamList);
    const resultCards = new Set<HTMLElement>();

    for (const h3 of doc.querySelectorAll<HTMLElement>('#rso h3, [data-webbroom-result] h3, .g h3')) {
      const link = h3.closest<HTMLAnchorElement>('a[href]');
      if (!link) continue;
      const card =
        link.closest<HTMLElement>('[data-webbroom-result], .MjjYud') ??
        findOuterSerpBlock(link);
      if (card && !ROOT_CONTAINERS.has(card.id)) {
        resultCards.add(card);
      }
    }

    for (const card of resultCards) {
      if (handledInPass.has(card)) continue;
      const link = card.querySelector<HTMLAnchorElement>('a[href^="http"]');
      if (!link) continue;

      const href = link.href;
      const matched = matchDomainRules(href, rules, settings.allowlist.domains);
      if (matched) {
        trackHide(card, `Blocked domain (${matched.raw})`, 'domains');
        handledInPass.add(card);
        counts.domains++;
        continue;
      }

      if (hiddenElements.has(card)) {
        restoreElement(card);
        hiddenElements.delete(card);
      }

      // Inline "Block site" button
      const existingBtn = card.querySelector('[data-webbroom-ui="block-site"]');
      if (!g.showInlineBlockButton) {
        existingBtn?.remove();
      } else if (!existingBtn) {
        const hostname = extractHostname(href);
        if (hostname) {
          const anchorTarget = card.querySelector('cite') ?? link;
          const btn = doc.createElement('button');
          btn.type = 'button';
          btn.className = 'webbroom-google-block-btn';
          btn.setAttribute('data-webbroom-ui', 'block-site');
          btn.setAttribute('aria-label', `Block site ${hostname}`);
          btn.textContent = 'Block site';
          btn.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            callbacks.onBlockDomain?.(hostname);
            callbacks.onRequestRescan?.();
          });
          anchorTarget.insertAdjacentElement('afterend', btn);
        }
      }
    }

    const total =
      counts.shorts +
      counts.watched +
      counts.aiOverview +
      counts.aiSlop +
      counts.ads +
      counts.domains;

    return { counts, total };
  };

  return {
    site: 'google',
    prepaintCss: GOOGLE_PREPAINT_CSS,
    styleId: 'webbroom-prepaint-google',
    spaEvents: [],
    syncGates,
    scan,
    reset,
  };
}

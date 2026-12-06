import { describe, expect, it } from 'vitest';
import {
  compileEffectiveGoogleRules,
  domainToMatchPattern,
  formatUBlacklistText,
  matchDomainRules,
  parseDomainRules,
  parseUBlacklistText,
} from '@/core/domainFilter';

describe('domainFilter', () => {
  it('matches uBlacklist match patterns across apex and subdomains', () => {
    const { rules, invalidLines } = parseDomainRules([
      '*://*.example-farm.com/*',
      'https://docs.mirror.io/scraped/*',
    ]);

    expect(invalidLines).toHaveLength(0);
    expect(matchDomainRules('https://example-farm.com/article/1', rules)).not.toBeNull();
    expect(matchDomainRules('https://www.example-farm.com/article/1', rules)).not.toBeNull();
    expect(matchDomainRules('https://sub.example-farm.com/x', rules)).not.toBeNull();
    expect(matchDomainRules('https://notexample-farm.com/x', rules)).toBeNull();

    expect(matchDomainRules('https://docs.mirror.io/scraped/react', rules)).not.toBeNull();
    expect(matchDomainRules('https://docs.mirror.io/official/react', rules)).toBeNull();
  });

  it('matches plain domain rules and regex rules', () => {
    const { rules, invalidLines } = parseDomainRules([
      'spam-blog.net',
      '*.ai-clone.org',
      '/^https?:\\/\\/.*\\bcheap-seo-\\d+\\.com\\//i',
    ]);

    expect(invalidLines).toHaveLength(0);
    expect(matchDomainRules('https://spam-blog.net/post', rules)).not.toBeNull();
    expect(matchDomainRules('https://en.spam-blog.net/post', rules)).not.toBeNull();
    expect(matchDomainRules('https://ai-clone.org/', rules)).not.toBeNull();
    expect(matchDomainRules('https://blog.cheap-seo-42.com/guide', rules)).not.toBeNull();
    expect(matchDomainRules('https://developer.mozilla.org/en-US/', rules)).toBeNull();
  });

  it('honors domain allowlist over starter and user blocklists', () => {
    const rules = compileEffectiveGoogleRules(['*://*.w3docs.com/*'], true);

    expect(matchDomainRules('https://www.w3docs.com/snippets/js.html', rules)).not.toBeNull();
    expect(
      matchDomainRules('https://www.w3docs.com/snippets/js.html', rules, ['w3docs.com']),
    ).toBeNull();
  });

  it('parses uBlacklist .txt with comments and reports invalid lines cleanly', () => {
    const raw = `
# My custom uBlacklist
@title SEO Spam
*://*.contentfarm.example/*
plainfarm.io
/unterminated-regex
not a valid rule !!!
    `;

    const parsed = parseUBlacklistText(raw);
    expect(parsed.rules).toHaveLength(2);
    expect(parsed.invalidLines).toHaveLength(2);
    expect(parsed.invalidLines[0]?.line).toBe('/unterminated-regex');
  });

  it('formats deduplicated uBlacklist text and converts hostnames to match patterns', () => {
    expect(domainToMatchPattern('www.SpamFarm.com')).toBe('*://*.spamfarm.com/*');
    expect(
      formatUBlacklistText(['  *://*.a.com/* ', '*://*.a.com/*', '', 'b.org']),
    ).toBe('*://*.a.com/*\nb.org');
  });
});

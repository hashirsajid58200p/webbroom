import { describe, expect, it } from 'vitest';
import {
  extractDocumentSiteName,
  extractRegistrableStem,
  resolveDisplaySiteName,
} from '@/core/siteName';

describe('siteName resolver', () => {
  it('extracts registrable stems cleanly across mirror subdomains and multi-part TLDs', () => {
    expect(extractRegistrableStem('news2.mediahub.top')).toBe('mediahub');
    expect(extractRegistrableStem('m1.streamportal.org')).toBe('streamportal');
    expect(extractRegistrableStem('www.bbc.co.uk')).toBe('bbc');
    expect(extractRegistrableStem('www.techdaily.example')).toBe('techdaily');
    expect(extractRegistrableStem('localhost')).toBe('localhost');
  });

  it('extracts og:site_name, application-name, and JSON-LD WebSite name while rejecting junk', () => {
    const parser = new DOMParser();

    const ogDoc = parser.parseFromString(
      '<html><head><meta property="og:site_name" content="Detect Adblock"></head></html>',
      'text/html',
    );
    expect(extractDocumentSiteName(ogDoc)).toBe('Detect Adblock');

    const jsonLdDoc = parser.parseFromString(
      `<html><head><script type="application/ld+json">{"@graph":[{"@type":"WebSite","name":"Forbes"}]}</script></head></html>`,
      'text/html',
    );
    expect(extractDocumentSiteName(jsonLdDoc)).toBe('Forbes');

    const junkDoc = parser.parseFromString(
      '<html><head><meta property="og:site_name" content="Just a moment..."></head></html>',
      'text/html',
    );
    expect(extractDocumentSiteName(junkDoc)).toBe('');
  });

  it('resolves display site names via 4-tier priority (platform -> meta -> title brand -> stem)', () => {
    // 1. Known platform wins
    expect(
      resolveDisplaySiteName({
        site: 'youtube',
        hostname: 'youtube.com',
        metaSiteName: 'YT',
        tabTitle: 'Video - YouTube',
      }),
    ).toBe('YouTube');

    // 2. Meta og:site_name wins over raw subdomain/title
    expect(
      resolveDisplaySiteName({
        site: null,
        hostname: 'news2.mediahub.top',
        metaSiteName: 'MediaHub',
        tabTitle: 'Browse Catalog',
      }),
    ).toBe('MediaHub');

    // 3. Title brand segment matching domain stem preserves original casing
    expect(
      resolveDisplaySiteName({
        site: null,
        hostname: 'news2.mediahub.top',
        tabTitle: 'MediaHub - Curated Video Catalog',
      }),
    ).toBe('MediaHub');

    expect(
      resolveDisplaySiteName({
        site: null,
        hostname: 'm1.streamportal.org',
        tabTitle: 'Documentary (2026) | StreamPortal',
      }),
    ).toBe('StreamPortal');

    expect(
      resolveDisplaySiteName({
        site: null,
        hostname: 'fileshare.example',
        tabTitle: 'Release Archive.zip - FileShare',
      }),
    ).toBe('FileShare');

    // 4. Clean domain stem fallback when title is unrelated
    expect(
      resolveDisplaySiteName({
        site: null,
        hostname: 'news2.mediahub.top',
        tabTitle: 'Watch Featured Videos Online',
      }),
    ).toBe('Mediahub');

    expect(
      resolveDisplaySiteName({
        site: null,
        hostname: '',
      }),
    ).toBe('All Websites');
  });
});

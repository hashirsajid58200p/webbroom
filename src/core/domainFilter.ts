import type { DomainParseResult, ParsedDomainRule } from './types';

/**
 * Curated, toggleable starter list of known programmatic SEO mirrors,
 * scraped Q&A copies, and content-farm patterns (uBlacklist syntax).
 */
export const STARTER_SPAM_RULES: readonly string[] = [
  '*://*.w3docs.com/*',
  '*://*.bobbyhadz.com/*',
  '*://*.copyprogramming.com/*',
  '*://*.codegrepper.com/*',
  '*://*.grepper.com/*',
  '*://*.javatpoint.com/*',
  '*://*.tutorialspoint.com/*',
  '*://*.geeksforgeeks.org/*',
  '*://*.programiz.com/*',
  '*://*.iteramos.com/*',
  '*://*.icode9.com/*',
  '*://*.developpaper.com/*',
  '*://*.techiedelight.com/*',
  '*://*.pinterest.com/*',
  '*://*.pinterest.co.uk/*',
  '*://*.quora.com/*',
  '*://*.softonic.com/*',
  '*://*.en.softonic.com/*',
  '*://*.howtogeek-mirror.example/*',
  '*://*.ai-content-farm.example/*',
];

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function wildcardToRegex(pattern: string): RegExp {
  const escaped = pattern.split('*').map(escapeRegex).join('.*');
  return new RegExp(`^${escaped}$`, 'i');
}

function compileHostPattern(hostPattern: string): RegExp {
  const normalized = hostPattern.trim().toLowerCase();
  if (normalized === '*') {
    return /^.+$/i;
  }
  if (normalized.startsWith('*.')) {
    const base = escapeRegex(normalized.slice(2));
    // Matches both apex (example.com) and any subdomain (sub.example.com) per uBlacklist convention
    return new RegExp(`^(?:.+\\.)?${base}$`, 'i');
  }
  return wildcardToRegex(normalized);
}

/**
 * Parses a single uBlacklist-compatible line:
 * - Match pattern: `*://*.example.com/*`, `https://spam.site/path/*`
 * - Regex rule: `/regex/i` or `/regex/`
 * - Plain domain / wildcard domain: `example.com`, `*.example.com`
 */
export function parseDomainRule(rawLine: string): ParsedDomainRule | null {
  const trimmed = rawLine.trim();
  if (!trimmed || trimmed.startsWith('#')) {
    return null;
  }

  // Strip optional uBlacklist title prefix like `@title` or rule comment
  if (trimmed.startsWith('@')) {
    return null;
  }

  // 1. Regex literal: /pattern/flags
  if (trimmed.startsWith('/')) {
    const lastSlash = trimmed.lastIndexOf('/');
    if (lastSlash <= 0) {
      throw new Error('Unterminated regex rule');
    }
    const body = trimmed.slice(1, lastSlash);
    const flags = trimmed.slice(lastSlash + 1);
    if (!/^[gimsuy]*$/.test(flags)) {
      throw new Error(`Invalid regex flags "${flags}"`);
    }
    // Strip stateful g/y flags for safe repeated .test() calls
    const safeFlags = flags.replace(/[gy]/g, '');
    return {
      raw: trimmed,
      kind: 'regex',
      urlRegex: new RegExp(body, safeFlags),
    };
  }

  // 2. Match pattern: <scheme>://<host><path>
  const matchPatternRe = /^(\*|https?|ftp):\/\/([^/]+)(\/.*)?$/i;
  const mp = matchPatternRe.exec(trimmed);
  if (mp) {
    const hostPart = mp[2];
    const pathPart = mp[3] ?? '/*';
    if (!hostPart || hostPart.includes(' ')) {
      throw new Error('Invalid host in match pattern');
    }
    return {
      raw: trimmed,
      kind: 'match-pattern',
      hostPattern: hostPart.toLowerCase(),
      hostRegex: compileHostPattern(hostPart),
      pathRegex: wildcardToRegex(pathPart),
    };
  }

  // 3. Plain domain or wildcard domain: example.com, *.example.com
  const domainRe = /^(?:\*\.)?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;
  if (domainRe.test(trimmed)) {
    const normalized = trimmed.toLowerCase();
    const hostPattern = normalized.startsWith('*.') ? normalized : `*.${normalized}`;
    return {
      raw: trimmed,
      kind: 'domain',
      hostPattern,
      hostRegex: compileHostPattern(hostPattern),
    };
  }

  throw new Error('Unrecognized domain or uBlacklist rule');
}

export function parseDomainRules(lines: readonly string[]): DomainParseResult {
  const rules: ParsedDomainRule[] = [];
  const invalidLines: Array<{ lineNumber: number; line: string; error: string }> = [];

  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('@')) {
      return;
    }
    try {
      const parsed = parseDomainRule(trimmed);
      if (parsed) {
        rules.push(parsed);
      }
    } catch (err) {
      invalidLines.push({
        lineNumber: index + 1,
        line: trimmed,
        error: err instanceof Error ? err.message : 'Invalid rule',
      });
    }
  });

  return { rules, invalidLines };
}

export function parseUBlacklistText(text: string): DomainParseResult {
  return parseDomainRules(text.split(/\r?\n/));
}

export function formatUBlacklistText(rules: readonly string[]): string {
  const unique = Array.from(
    new Set(rules.map((r) => r.trim()).filter((r) => r.length > 0)),
  );
  return unique.join('\n');
}

export function domainToMatchPattern(hostname: string): string {
  const clean = hostname
    .trim()
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/\/.*$/, '');
  return `*://*.${clean}/*`;
}

export function extractHostname(urlOrDomain: string): string | null {
  const trimmed = urlOrDomain.trim();
  if (!trimmed) return null;
  try {
    const parsed = trimmed.includes('://')
      ? new URL(trimmed)
      : new URL(`https://${trimmed}`);
    return parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function isHostAllowlisted(
  urlOrDomain: string,
  allowlistedDomains: readonly string[],
): boolean {
  const host = extractHostname(urlOrDomain);
  if (!host) return false;

  for (const allowed of allowlistedDomains) {
    const cleanAllowed = allowed.trim().toLowerCase().replace(/^\*\./, '').replace(/^www\./, '');
    if (!cleanAllowed) continue;
    if (host === cleanAllowed || host.endsWith(`.${cleanAllowed}`)) {
      return true;
    }
  }
  return false;
}

export function matchDomainRules(
  urlString: string,
  rules: readonly ParsedDomainRule[],
  allowlistedDomains: readonly string[] = [],
): ParsedDomainRule | null {
  if (isHostAllowlisted(urlString, allowlistedDomains)) {
    return null;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = urlString.includes('://')
      ? new URL(urlString)
      : new URL(`https://${urlString}`);
  } catch {
    return null;
  }

  const hostname = parsedUrl.hostname.toLowerCase();
  const pathWithQuery = `${parsedUrl.pathname}${parsedUrl.search}`;

  for (const rule of rules) {
    if (rule.kind === 'regex' && rule.urlRegex) {
      if (rule.urlRegex.test(parsedUrl.href)) {
        return rule;
      }
    } else if (rule.kind === 'match-pattern' && rule.hostRegex && rule.pathRegex) {
      if (rule.hostRegex.test(hostname) && rule.pathRegex.test(pathWithQuery)) {
        return rule;
      }
    } else if (rule.kind === 'domain' && rule.hostRegex) {
      if (rule.hostRegex.test(hostname)) {
        return rule;
      }
    }
  }

  return null;
}

export function compileEffectiveGoogleRules(
  userRules: readonly string[],
  useStarterSpamList: boolean,
): ParsedDomainRule[] {
  const combined = useStarterSpamList
    ? [...STARTER_SPAM_RULES, ...userRules]
    : [...userRules];
  return parseDomainRules(combined).rules;
}

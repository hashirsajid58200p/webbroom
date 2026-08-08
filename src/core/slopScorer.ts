import {
  AI_CLICHE_RULES,
  BOT_REPLY_PATTERNS,
  ENGAGEMENT_BAIT_RULES,
  FALSE_POSITIVE_EXEMPTIONS,
  SENSITIVITY_THRESHOLDS,
} from './slopLexicon';
import type {
  SlopScoreOptions,
  SlopScoreResult,
  SlopSignalMatch,
} from './types';

const EMOJI_BULLET_LINE_RE =
  /^\s*(?:[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]|[✅❌⚡🔥🚀✨💡📌🎯👇👉🧵⭐️])\s+\S/u;

const SYMMETRIC_BOLD_COLON_RE =
  /^\s*(?:(?:\d+[.)]|[-*•])\s+)?(?:\*\*[^*\n]{2,40}:\*\*|\*\*[^*\n]{2,40}\*\*\s*[:—-]|(?:[A-Z][A-Za-z0-9 '&/-]{1,32}):\s+\S)/;

const NUMBERED_LIST_LINE_RE = /^\s*\d+[.)]\s+\S/;

const HASHTAG_RE = /(?:^|\s)#[a-z0-9_]{2,}/gi;

const MIN_POST_LENGTH = 40;
const MAX_BOT_REPLY_LENGTH = 120;

function detectCadenceSignals(text: string): {
  matches: SlopSignalMatch[];
  hasListicleCadence: boolean;
} {
  const matches: SlopSignalMatch[] = [];
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  let hasListicleCadence = false;

  // 1. High em-dash density in short/medium posts (>= 3 em-dashes in <= 1200 chars)
  const emDashCount = (text.match(/—/g) ?? []).length;
  if (emDashCount >= 3 && text.length <= 1400) {
    matches.push({
      id: 'cadence-em-dash-density',
      category: 'cadence',
      label: `High em-dash cadence (${emDashCount}× "—")`,
      weight: emDashCount >= 5 ? 24 : 18,
    });
  }

  // 2. Emoji-led bullet lists (>= 3 lines)
  const emojiBulletCount = lines.filter((line) => EMOJI_BULLET_LINE_RE.test(line)).length;
  if (emojiBulletCount >= 3) {
    hasListicleCadence = true;
    matches.push({
      id: 'cadence-emoji-bullets',
      category: 'cadence',
      label: `Emoji-led listicle (${emojiBulletCount} bullet lines)`,
      weight: emojiBulletCount >= 5 ? 28 : 22,
    });
  }

  // 3. Symmetric bold-colon or Label: lead-ins across >= 3 items
  let boldColonLines = 0;
  let numberedLines = 0;
  for (const line of lines) {
    if (SYMMETRIC_BOLD_COLON_RE.test(line)) boldColonLines++;
    if (NUMBERED_LIST_LINE_RE.test(line)) numberedLines++;
  }

  // Also detect inline numbered bold-colon sequences like "1. **Speed:** ... 2. **Scale:** ... 3. **Security:** ..."
  const inlineBoldColonCount = (text.match(/\d+\.\s*\*\*[^*\n]{2,35}:?\*\*\s*:?/g) ?? []).length;
  const effectiveBoldColon = Math.max(boldColonLines, inlineBoldColonCount);

  if (effectiveBoldColon >= 3) {
    hasListicleCadence = true;
    matches.push({
      id: 'cadence-symmetric-bold-list',
      category: 'cadence',
      label: `AI listicle pattern (${effectiveBoldColon} symmetric lead-ins)`,
      weight: effectiveBoldColon >= 5 ? 28 : 22,
    });
  } else if (numberedLines >= 4 && lines.length <= numberedLines + 3) {
    hasListicleCadence = true;
    matches.push({
      id: 'cadence-numbered-listicle',
      category: 'cadence',
      label: `Rigid numbered listicle (${numberedLines} items)`,
      weight: 14,
    });
  }

  // 4. Hashtag stuffing (>= 5 hashtags)
  const hashtagCount = (text.match(HASHTAG_RE) ?? []).length;
  if (hashtagCount >= 5) {
    matches.push({
      id: 'cadence-hashtag-stuffing',
      category: 'cadence',
      label: `Hashtag stuffing (${hashtagCount} tags)`,
      weight: 16,
    });
  }

  // 5. Short staccato LinkedIn/X broetry (6+ single-sentence paragraph breaks)
  const shortLineBreakParagraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && p.length <= 75);
  if (shortLineBreakParagraphs.length >= 6) {
    hasListicleCadence = true;
    matches.push({
      id: 'cadence-broetry',
      category: 'cadence',
      label: `Staccato engagement-bait spacing (${shortLineBreakParagraphs.length} micro-paragraphs)`,
      weight: 18,
    });
  }

  return { matches, hasListicleCadence };
}

function hasAuthenticConversationalMarker(text: string): boolean {
  return /\b(?:tbh|idk|fwiw|afaik|imo|imho|weirdly enough|ran into this|my repro|just tested|local build|yesterday i tried|i broke)\b/i.test(
    text,
  );
}

export function scoreText(
  rawText: string,
  options: SlopScoreOptions = {},
): SlopScoreResult {
  const sensitivity = options.sensitivity ?? 'balanced';
  const context = options.context ?? 'post';
  const flagBotReplies = options.flagBotReplies ?? context === 'comment';
  const flagEngagementBait = options.flagEngagementBait ?? true;
  const threshold = SENSITIVITY_THRESHOLDS[sensitivity];

  const text = rawText.trim();
  if (!text) {
    return {
      score: 0,
      rawScore: 0,
      threshold,
      verdict: 'clean',
      reasons: [],
      matchedSignals: [],
      matches: [],
      exemptions: [],
    };
  }

  const matches: SlopSignalMatch[] = [];
  const exemptions: SlopSignalMatch[] = [];

  // Comment low-signal bot replies (< 120 chars)
  if (context === 'comment' && flagBotReplies && text.length < MAX_BOT_REPLY_LENGTH) {
    for (const rule of BOT_REPLY_PATTERNS) {
      const m = rule.pattern.exec(text);
      if (m) {
        matches.push({
          id: rule.id,
          category: rule.category,
          label: rule.label,
          weight: rule.weight,
          excerpt: m[0].trim(),
        });
        break;
      }
    }
  }

  // False-positive safeguard: ignore short casual posts (< 40 chars) unless already matched as a comment bot reply
  if (text.length < MIN_POST_LENGTH && matches.length === 0) {
    return {
      score: 0,
      rawScore: 0,
      threshold,
      verdict: 'clean',
      reasons: [],
      matchedSignals: [],
      matches: [],
      exemptions: [],
    };
  }

  if (text.length >= MIN_POST_LENGTH) {
    // 1. AI Cliché vocabulary
    for (const rule of AI_CLICHE_RULES) {
      const m = rule.pattern.exec(text);
      if (m) {
        matches.push({
          id: rule.id,
          category: rule.category,
          label: rule.label,
          weight: rule.weight,
          excerpt: m[0].trim(),
        });
      }
    }

    // 2. Engagement & ragebait templates
    if (flagEngagementBait) {
      for (const rule of ENGAGEMENT_BAIT_RULES) {
        const m = rule.pattern.exec(text);
        if (m) {
          matches.push({
            id: rule.id,
            category: rule.category,
            label: rule.label,
            weight: rule.weight,
            excerpt: m[0].trim(),
          });
        }
      }
    }

    // 3. Formatting cadence
    const cadence = detectCadenceSignals(text);
    matches.push(...cadence.matches);

    // 4. False-positive negative-weight safeguards
    for (const rule of FALSE_POSITIVE_EXEMPTIONS) {
      if (rule.pattern.test(text)) {
        exemptions.push({
          id: rule.id,
          category: 'exemption',
          label: rule.label,
          weight: rule.weight,
        });
      }
    }

    if (!cadence.hasListicleCadence && hasAuthenticConversationalMarker(text)) {
      exemptions.push({
        id: 'exempt-human-conversational',
        category: 'exemption',
        label: 'Authentic conversational prose without listicle cadence',
        weight: -20,
      });
    }
  }

  const positiveSum = matches.reduce((sum, item) => sum + item.weight, 0);
  const negativeSum = exemptions.reduce((sum, item) => sum + item.weight, 0);
  const rawScore = positiveSum + negativeSum;
  const score = Math.max(0, Math.min(100, rawScore));

  // Sort reasons by highest positive weight first so the 1-line collapse stub shows the most informative reason
  const sortedMatches = [...matches].sort((a, b) => b.weight - a.weight);
  const reasons = sortedMatches.map((m) => m.label);
  const matchedSignals = sortedMatches.map((m) => m.id);

  return {
    score,
    rawScore,
    threshold,
    verdict: score >= threshold ? 'slop' : 'clean',
    reasons,
    matchedSignals,
    matches: sortedMatches,
    exemptions,
  };
}

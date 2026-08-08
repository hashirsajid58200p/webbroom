import type { SensitivityLevel, SlopSignalCategory } from './types';

export const SENSITIVITY_THRESHOLDS: Record<SensitivityLevel, number> = {
  light: 75,
  balanced: 55,
  strict: 38,
};

export interface PhraseRule {
  id: string;
  category: Exclude<SlopSignalCategory, 'cadence' | 'exemption'>;
  label: string;
  weight: number;
  pattern: RegExp;
}

export interface ExemptionRule {
  id: string;
  label: string;
  weight: number;
  pattern: RegExp;
}

export const AI_CLICHE_RULES: readonly PhraseRule[] = [
  {
    id: 'cliche-fast-paced',
    category: 'cliche',
    label: 'AI template opener ("fast-paced world")',
    weight: 24,
    pattern: /\bin today['’]?s fast[- ]paced (?:world|landscape|digital age|era)\b/i,
  },
  {
    id: 'cliche-delve',
    category: 'cliche',
    label: 'AI cliché ("delve into")',
    weight: 22,
    pattern: /\b(?:let['’]?s\s+)?delve\s+(?:deep(?:er)?\s+)?into\b/i,
  },
  {
    id: 'cliche-important-to-note',
    category: 'cliche',
    label: 'AI filler ("it\'s important to note")',
    weight: 16,
    pattern: /\bit(?:['’]s|\s+is)\s+(?:important|worth|crucial)\s+to\s+note\b/i,
  },
  {
    id: 'cliche-in-conclusion',
    category: 'cliche',
    label: 'Essay closer ("in conclusion")',
    weight: 15,
    pattern: /\b(?:in conclusion|to sum up|all in all),/i,
  },
  {
    id: 'cliche-game-changer',
    category: 'cliche',
    label: 'Hype cliché ("game-changer")',
    weight: 15,
    pattern: /\bgame[- ]changer\b/i,
  },
  {
    id: 'cliche-rich-tapestry',
    category: 'cliche',
    label: 'LLM trope ("rich tapestry")',
    weight: 25,
    pattern: /\brich tapestry\b/i,
  },
  {
    id: 'cliche-testament',
    category: 'cliche',
    label: 'LLM trope ("stands as a testament")',
    weight: 24,
    pattern: /\b(?:stands|serves)\s+as\s+a\s+testament\b/i,
  },
  {
    id: 'cliche-unlock-power',
    category: 'cliche',
    label: 'Marketing slop ("unlock the power of")',
    weight: 20,
    pattern: /\bunlock\s+the\s+(?:full\s+)?(?:power|potential)\s+of\b/i,
  },
  {
    id: 'cliche-heres-why',
    category: 'cliche',
    label: 'Listicle lead-in ("here\'s why:")',
    weight: 14,
    pattern: /\bhere['’]?s\s+(?:why|how|what)\s*:/i,
  },
  {
    id: 'cliche-break-it-down',
    category: 'cliche',
    label: 'Template transition ("let\'s break it down")',
    weight: 16,
    pattern: /\blet['’]?s\s+break\s+(?:it|this)\s+down\b/i,
  },
  {
    id: 'cliche-whether-beginner',
    category: 'cliche',
    label: 'SEO filler ("whether you\'re a beginner or")',
    weight: 22,
    pattern: /\bwhether\s+you(?:['’]re|\s+are)\s+a\s+(?:beginner|novice|seasoned)\s+or\b/i,
  },
  {
    id: 'cliche-revolutionize',
    category: 'cliche',
    label: 'Hype cliché ("revolutionize the way")',
    weight: 18,
    pattern: /\brevolutioniz(?:e|ing)\s+the\s+way\b/i,
  },
  {
    id: 'cliche-ever-evolving',
    category: 'cliche',
    label: 'AI filler ("ever-evolving landscape")',
    weight: 20,
    pattern: /\bever[- ]evolving\s+(?:landscape|world|ecosystem|industry)\b/i,
  },
  {
    id: 'cliche-navigating-complexities',
    category: 'cliche',
    label: 'LLM trope ("navigating the complexities")',
    weight: 20,
    pattern: /\bnavigating\s+the\s+(?:complexities|nuances|challenges)\s+of\b/i,
  },
  {
    id: 'cliche-not-just-but',
    category: 'cliche',
    label: 'LLM antithesis ("it\'s not just X, it\'s Y")',
    weight: 14,
    pattern: /\bit['’]?s\s+not\s+(?:just|only|merely)\s+[^.!?\n]{3,40}[,;—-]\s*it['’]?s\b/i,
  },
  {
    id: 'cliche-double-edged-sword',
    category: 'cliche',
    label: 'AI cliché ("double-edged sword")',
    weight: 12,
    pattern: /\bdouble[- ]edged\s+sword\b/i,
  },
  {
    id: 'cliche-harness-power',
    category: 'cliche',
    label: 'Marketing slop ("harness the power")',
    weight: 18,
    pattern: /\bharness(?:ing)?\s+the\s+power\s+of\b/i,
  },
];

export const ENGAGEMENT_BAIT_RULES: readonly PhraseRule[] = [
  {
    id: 'bait-unpopular-opinion',
    category: 'engagement-bait',
    label: 'Engagement bait ("Unpopular opinion:")',
    weight: 20,
    pattern: /\bunpopular\s+opinion\s*[:\-–—]/i,
  },
  {
    id: 'bait-hot-take',
    category: 'engagement-bait',
    label: 'Engagement bait ("Hot take:")',
    weight: 18,
    pattern: /\bhot\s+take\s*[:\-–—]/i,
  },
  {
    id: 'bait-read-that-again',
    category: 'engagement-bait',
    label: 'Engagement bait ("Read that again.")',
    weight: 22,
    pattern: /\bread\s+(?:that|this)\s+again\.?/i,
  },
  {
    id: 'bait-most-people-dont-realize',
    category: 'engagement-bait',
    label: 'Bait hook ("Most people don\'t realize")',
    weight: 18,
    pattern: /\bmost\s+people\s+(?:don['’]?t|never)\s+realize\b/i,
  },
  {
    id: 'bait-thread-emoji',
    category: 'engagement-bait',
    label: 'Thread bait ("Thread 🧵" / "A thread")',
    weight: 22,
    pattern: /(?:\b(?:a\s+)?thread\s*🧵|🧵\s*(?:1\/\d+|thread)|\b1\/(?:[5-9]|[1-9]\d)\b)/i,
  },
  {
    id: 'bait-stop-scrolling',
    category: 'engagement-bait',
    label: 'Attention bait ("Stop scrolling")',
    weight: 24,
    pattern: /\bstop\s+scrolling\b/i,
  },
  {
    id: 'bait-agree-cta',
    category: 'engagement-bait',
    label: 'Engagement CTA ("Agree? 👇" / "Thoughts? 👇")',
    weight: 20,
    pattern: /\b(?:agree|thoughts|disagree)\?\s*(?:👇|⬇️|💬|let me know in the comments)/i,
  },
  {
    id: 'bait-comment-to-get',
    category: 'engagement-bait',
    label: 'Reply-farming CTA ("Comment X and I\'ll send")',
    weight: 30,
    pattern:
      /\b(?:comment|reply|dm)\s+["'“”]?[a-z0-9_-]{1,20}["'“”]?\s+(?:below\s+)?and\s+i['’]?ll\s+(?:send|dm|share)\b/i,
  },
  {
    id: 'bait-bookmark-this',
    category: 'engagement-bait',
    label: 'Bookmark farming ("Bookmark this before")',
    weight: 18,
    pattern: /\b(?:bookmark|save)\s+this\s+(?:post|thread|now|before|for later)\b/i,
  },
  {
    id: 'bait-nobody-talking-about',
    category: 'engagement-bait',
    label: 'Clickbait hook ("Nobody is talking about")',
    weight: 18,
    pattern: /\b(?:nobody|no one)\s+is\s+talking\s+about\b/i,
  },
];

export const BOT_REPLY_PATTERNS: readonly PhraseRule[] = [
  {
    id: 'bot-came-here-to-say',
    category: 'bot-reply',
    label: 'Low-signal reply ("Came here to say this")',
    weight: 60,
    pattern: /^\s*(?:literally\s+)?came\s+here\s+to\s+say\s+this[.!💯🙌🔥\s]*$/i,
  },
  {
    id: 'bot-this-is-the-way',
    category: 'bot-reply',
    label: 'Low-signal reply ("This is the way")',
    weight: 60,
    pattern: /^\s*this\s+is\s+the\s+way[.!💯🙌\s]*$/i,
  },
  {
    id: 'bot-couldnt-agree-more',
    category: 'bot-reply',
    label: 'Generic bot agreement ("Couldn\'t agree more")',
    weight: 60,
    pattern: /^\s*(?:i\s+)?couldn['’]?t\s+agree\s+more[.!💯🙌🔥👏\s]*$/i,
  },
  {
    id: 'bot-great-post',
    category: 'bot-reply',
    label: 'Generic bot praise ("Great post, thanks for sharing")',
    weight: 65,
    pattern:
      /^\s*(?:great|awesome|amazing|insightful|fantastic)\s+(?:post|thread|share|point)[,!]?\s*(?:thanks?\s+for\s+sharing)?[.!💯🙌🔥👏🚀\s]*$/i,
  },
  {
    id: 'bot-just-this',
    category: 'bot-reply',
    label: 'Low-signal reply ("This." / "100% this")',
    weight: 58,
    pattern: /^\s*(?:100%\s+|so\s+much\s+|underrated\s+comment[,.!\s]*)?(?:this|facts|preach|fr|real)[.!💯👆🙌\s]*$/i,
  },
  {
    id: 'bot-spot-on',
    category: 'bot-reply',
    label: 'Generic bot reply ("Spot on!")',
    weight: 55,
    pattern: /^\s*(?:spot\s+on|well\s+said|nail\s+on\s+the\s+head|so\s+true)[.!💯👏🙌🔥\s]*$/i,
  },
];

export const FALSE_POSITIVE_EXEMPTIONS: readonly ExemptionRule[] = [
  {
    id: 'exempt-code-block',
    label: 'Contains fenced code block or diff hunk',
    weight: -32,
    pattern: /```[\s\S]{10,}```|^@@\s+-\d+,\d+\s+\+\d+,\d+\s+@@/m,
  },
  {
    id: 'exempt-stack-trace',
    label: 'Contains stack trace or error diagnostic',
    weight: -28,
    pattern:
      /(?:\bat\s+[\w.$]+\s*\([^)]+:\d+:\d+\)|Traceback \(most recent call last\)|TypeError:|ReferenceError:|ENOENT:|SIGSEGV|exit code \d+)/,
  },
  {
    id: 'exempt-cli-commands',
    label: 'Contains concrete CLI flags or shell commands',
    weight: -22,
    pattern:
      /(?:^|\s)(?:git|npm|pnpm|cargo|docker|kubectl|curl|rg|grep|pytest|vitest|go\s+test|rustc|ffmpeg)\s+[^\n]*--?[a-z0-9-]+/i,
  },
  {
    id: 'exempt-technical-urls',
    label: 'Links to issue tracker, commit, RFC, or docs',
    weight: -24,
    pattern:
      /https?:\/\/(?:github\.com\/[\w.-]+\/[\w.-]+\/(?:issues|pull|commit|blob)\/|datatracker\.ietf\.org|developer\.mozilla\.org|bugzilla\.|arxiv\.org\/abs\/)/i,
  },
  {
    id: 'exempt-inline-code-density',
    label: 'Contains concrete inline code or file paths',
    weight: -20,
    pattern:
      /(?:`[^`\n]{2,60}`[\s\S]*`[^`\n]{2,60}`|(?:src|lib|pkg|cmd)\/[\w.-]+\/[\w.-]+\.(?:ts|tsx|js|py|rs|go|c|cpp|h|css|sql))/,
  },
];

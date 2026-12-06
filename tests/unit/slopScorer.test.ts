import { describe, expect, it } from 'vitest';
import { scoreText } from '@/core/slopScorer';

describe('slopScorer', () => {
  it('flags obvious multi-signal AI listicle slop with clear reasons', () => {
    const sample = `
In today's fast-paced world, let's delve into how AI is a true game-changer.
Here's why:
1. **Speed:** Unlock the power of instant workflows.
2. **Scale:** Revolutionize the way teams collaborate across time zones.
3. **Security:** It's important to note that resilience stands as a testament to modern engineering.
In conclusion, whether you're a beginner or an expert, this is worth watching.
    `;

    const result = scoreText(sample, { sensitivity: 'balanced' });
    expect(result.verdict).toBe('slop');
    expect(result.score).toBeGreaterThanOrEqual(75);
    expect(result.reasons.length).toBeGreaterThanOrEqual(4);
    expect(result.matchedSignals).toContain('cliche-fast-paced');
    expect(result.matchedSignals).toContain('cliche-delve');
    expect(result.matchedSignals).toContain('cadence-symmetric-bold-list');
  });

  it('detects emoji-led bullets and engagement bait templates', () => {
    const sample = `
Stop scrolling. Most people don't realize how easy it is to 10x your output.
Thread 🧵 1/12

🚀 Build faster systems every morning
✨ Ship without friction or overhead
💡 Automate boring tasks immediately
📌 Bookmark this thread before it gets deleted

Comment "SYSTEM" and I'll send you the Notion template. Agree? 👇
    `;

    const result = scoreText(sample, { sensitivity: 'balanced', context: 'tweet' });
    expect(result.verdict).toBe('slop');
    expect(result.score).toBeGreaterThanOrEqual(75);
    expect(result.matchedSignals).toContain('cadence-emoji-bullets');
    expect(result.matchedSignals).toContain('bait-stop-scrolling');
    expect(result.matchedSignals).toContain('bait-comment-to-get');
  });

  it('detects high em-dash cadence combined with LLM tropes', () => {
    const sample =
      "Navigating the complexities of distributed teams isn't easy — it's not just about tools — it's about culture — a rich tapestry of shared rituals — and it stands as a testament to intentional leadership.";

    const result = scoreText(sample, { sensitivity: 'balanced' });
    expect(result.verdict).toBe('slop');
    expect(result.matchedSignals).toContain('cadence-em-dash-density');
    expect(result.matchedSignals).toContain('cliche-rich-tapestry');
  });

  it('flags low-signal bot replies only in comment context when enabled', () => {
    const commentRes = scoreText('Came here to say this!! 💯', {
      context: 'comment',
      flagBotReplies: true,
    });
    expect(commentRes.verdict).toBe('slop');
    expect(commentRes.matchedSignals).toContain('bot-came-here-to-say');

    const disabledRes = scoreText('Came here to say this!! 💯', {
      context: 'comment',
      flagBotReplies: false,
    });
    expect(disabledRes.verdict).toBe('clean');
    expect(disabledRes.score).toBe(0);

    const postRes = scoreText('This is the way.', { context: 'post' });
    expect(postRes.verdict).toBe('clean');
    expect(postRes.score).toBe(0);
  });

  it('protects short casual human posts under 40 chars from false positives', () => {
    const res = scoreText('Game-changer honestly!', { sensitivity: 'strict' });
    expect(res.score).toBe(0);
    expect(res.verdict).toBe('clean');
  });

  it('applies negative-weight false-positive safeguards for genuine technical posts', () => {
    const technicalPost = `
I ran into a weird build failure today — honestly a game-changer once I found the flag — check https://github.com/vitejs/vite/issues/14221 for the full repro.

\`\`\`ts
export function patchConfig(root: string) {
  return root.replace(/\\\\/g, '/');
}
\`\`\`

Running \`git bisect --first-parent\` pointed right at \`src/core/domEngine.ts\`.
TypeError: Cannot read properties of undefined (reading 'observe')
    at attachObserver (src/core/domEngine.ts:44:12)
    `;

    const result = scoreText(technicalPost, { sensitivity: 'balanced' });
    expect(result.verdict).toBe('clean');
    expect(result.exemptions.length).toBeGreaterThanOrEqual(3);
    expect(result.score).toBeLessThan(result.threshold);
  });

  it('keeps normal human prose clean even at strict sensitivity', () => {
    const humanPost =
      'Spent the weekend tuning my local Postgres container and finally dropped the query time from 920ms down to 14ms by replacing a correlated subquery with a composite index on (account_id, created_at).';

    const result = scoreText(humanPost, { sensitivity: 'strict' });
    expect(result.verdict).toBe('clean');
    expect(result.score).toBe(0);
  });

  it('respects light, balanced, and strict sensitivity thresholds', () => {
    const borderline =
      "Hot take: Most people don't realize that tiny CLI utilities outlive big frameworks by a decade. It's important to note that boring tools age well.";

    const light = scoreText(borderline, { sensitivity: 'light' });
    const balanced = scoreText(borderline, { sensitivity: 'balanced' });
    const strict = scoreText(borderline, { sensitivity: 'strict' });

    expect(light.threshold).toBe(75);
    expect(balanced.threshold).toBe(55);
    expect(strict.threshold).toBe(38);
    expect(light.score).toBe(balanced.score);
    expect(light.verdict).toBe('clean');
    expect(strict.verdict).toBe('slop');
  });

  it('executes in under 1ms per post on average', () => {
    const sample =
      "In today's fast-paced world, let's delve into why modular TypeScript architectures matter. Here's why: 1. **Clarity:** Easy to read. 2. **Speed:** Fast builds. 3. **Safety:** Fewer regressions.";
    const iterations = 200;
    const start = performance.now();
    for (let i = 0; i < iterations; i++) {
      scoreText(sample);
    }
    const elapsedPerPost = (performance.now() - start) / iterations;
    expect(elapsedPerPost).toBeLessThan(1);
  });
});

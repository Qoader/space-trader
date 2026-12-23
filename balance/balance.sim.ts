/**
 * Runs the balance bot. Not a test: `pnpm test:unit` and CI never pick it up. Start it with
 * `pnpm balance`, and only when asked to check balance (see balance/README.md).
 */
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import { formatReport, play, STRATEGIES } from './bot';

const list = (value: string | undefined, fallback: string): string[] =>
  (value ?? fallback)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

test('balance bot', { timeout: 3_600_000 }, () => {
  const strategies = list(process.env.BALANCE_STRATEGIES, Object.keys(STRATEGIES).join(','));
  const seeds = list(process.env.BALANCE_SEEDS, '1,2,5').map(Number);
  const jumps = Number(process.env.BALANCE_JUMPS ?? 200);
  const out = process.env.BALANCE_OUT ?? join(tmpdir(), 'space-trader-balance.txt');
  const unknown = strategies.filter((s) => !(s in STRATEGIES));
  if (unknown.length > 0)
    throw new Error(
      `Unknown strategies: ${unknown.join(', ')}. Known: ${Object.keys(STRATEGIES).join(', ')}`
    );
  const sections: string[] = [`${jumps} jumps, seeds ${seeds.join(', ')}`];
  for (const name of strategies)
    for (const seed of seeds) {
      sections.push(formatReport(play(seed, jumps, name, STRATEGIES[name]!)));
      // Written after every run, so a long session can be read while it goes on.
      writeFileSync(out, sections.join('\n') + '\n');
    }
});

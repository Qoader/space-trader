import { defineConfig } from 'vitest/config';

/** Only for `pnpm balance`: the root config's `src/**\/*.test.ts` never matches the bot. */
export default defineConfig({
  test: { include: ['balance/**/*.sim.ts'], environment: 'node' }
});

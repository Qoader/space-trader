# Notes for agents

Read `README.md` first: its "Module ownership" section says which module owns what.

**Please add your own tips.** If something cost you time, add a short note to the matching
section before you finish. Fix or remove a tip that turns out to be wrong.

## Checks

```bash
pnpm verify        # check, lint, format:check, test:unit, build
pnpm test:e2e      # Playwright; also runs in CI
```

- Vitest and the Vite build strip types without checking them. Only `pnpm check` type-checks.
- Prettier is enforced in CI (`pnpm format:check`). Run `pnpm format` before committing.

## Toolchain

- Node comes from nvm: `source ~/.nvm/nvm.sh && nvm use 26`. `pnpm test:unit` fails at once
  on another major version (`scripts/check-node-version.mjs`).
- TypeScript is pinned to `~6.0`: typescript-eslint and svelte-check do not support
  TypeScript 7 yet. Check `pnpm peers check` before raising it.
- `minimumReleaseAge` (one week) means `pnpm add foo@latest` can resolve to an older version
  than npm shows. That is intended.
- pixi.js ships agent skills; pnpm lists them as "awaiting approval" after each install. They
  are not needed to build; approve with `pnpm approve pixi.js` only if you want them.

## Low-memory machines

- The dev VM has about 1 GB of RAM plus swap. Run e2e on one worker:
  `pnpm exec playwright test --workers=1`. If nothing listens on port 4173, Playwright builds
  and serves the app itself.
- Only the Chromium headless shell is installed:
  `pnpm exec playwright install chromium --only-shell`.

## Gameplay rules that surprise tests

- The player starts **orbiting** a planet whose civilization has a shipyard (`startingPlanet`),
  so "Dock" is available immediately.
- Planets move. A canvas tap lands on whatever planet is there at that moment, and a tap on the
  planet the ship already orbits does nothing. E2E tests tap the star at the centre, which no
  orbit comes near.
- `flyToPlanet` and `flyToPoint` are ignored in galaxy view.
- Jumps wear the hull (`HULL_WEAR_PER_LIGHT_YEAR`) but never below 1.
- Shipyard upgrades need tech level ≥ next upgrade level.

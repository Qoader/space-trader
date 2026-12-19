# Space Trader

Mobile-first 2D space trading game built with Svelte, PixiJS, Vite and TypeScript.

Fly your ship between the planets of a star system, then jump between star systems on the
galaxy map. Planets may host civilizations: dock with them to buy and sell resources, refuel,
repair your hull and upgrade your ship. Each civilization's economy makes some goods cheap and
others valuable, so buy low in one system and sell high in another. Markets hold limited stock:
buying drains it and raises the price, selling adds to it and lowers the price. Every market in a
system restocks once you jump out of it.

Play it at <https://qoader.github.io/space-trader/>.

## Development

Requires Node 26 (see `.node-version`) and pnpm 12.

```bash
pnpm install
pnpm dev
```

Quality checks:

```bash
pnpm check         # svelte-check: the only step that type-checks
pnpm lint
pnpm format:check
pnpm test:unit     # Vitest
pnpm build
pnpm test:e2e      # Playwright (headless Chromium, phone and desktop profiles)
pnpm verify        # everything above except e2e
```

First-time e2e setup: `pnpm exec playwright install chromium --only-shell`.

Dependencies only install versions that have been published for at least a week
(`minimumReleaseAge` in `pnpm-workspace.yaml`).

URL parameters: `?seed=42` picks the galaxy, `?speed=20` speeds up in-system flight (the e2e
tests use both).

## Deployment

`.github/workflows/deploy.yml` runs on every push and pull request: type check, lint, format
check, unit tests, build and e2e tests. On `main` it then publishes `dist/` to the `gh-pages`
branch. GitHub Pages serves that branch (Settings → Pages → Deploy from a branch → `gh-pages`,
root). Vite's `base` is `/space-trader/` to match the Pages URL.

## Module ownership

Rules (`src/game/`, no Pixi or DOM; ESLint forbids importing `pixi.js` here):

- `random.ts`: seeded random streams. Game rules never use `Math.random`.
- `galaxy.ts`: galaxy, star system and planet generation from one seed, orbits, start position.
- `civilizations.ts`: economies and how they bend prices. `resources.ts`: tradeable goods.
- `market.ts`: market stocks and prices. Each civilization holds a limited stock of every
  resource (none of what it consumes or is too primitive to make); the price of each unit
  depends on the economy and on the stock. `trading.ts`: buying, selling, refuelling, repairs
  and upgrades. Every transaction returns a new `Ship` (and, for trades, a new `Stock`) or a
  refusal reason; ships and stocks are immutable.
- `ship.ts`: ship state, upgrade levels and the stats derived from them.
- `navigation.ts`: interstellar jumps (range, fuel, hull wear).
- `gameController.ts`: one game session. Owns the mutable state, the `tick(dt)` simulation and
  every command the UI may issue, and publishes a `GameSnapshot` to Svelte only when something
  discrete changes (never per frame).

Rendering (`src/render/`):

- `gameRuntime.ts`: the Pixi application, frame loop, drawing of the system and galaxy views,
  and pointer input (tap, double tap to reset the view, drag to pan, wheel or pinch to zoom). It reads controller state each
  frame and holds no rules.
- `camera.ts`: pure pan and zoom per view, its limits, and the zoom thresholds that switch
  between the system view and the galaxy map.
- `viewport.ts`: pure world ↔ screen mapping. `palette.ts`: colours.

UI (`src/components/`): Svelte components render the snapshot and call controller commands.
`Hud.svelte` (gauges, controls, destinations), `JumpPanel.svelte` (galaxy map targets),
`StationDialog.svelte` (market and shipyard).

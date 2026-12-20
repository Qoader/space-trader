# Space Trader

Mobile-first 2D space trading game built with Svelte, PixiJS, Vite and TypeScript.

Fly your ship between the planets of a star system, then jump between star systems on the
endless galaxy map: clusters of stars joined by lanes, whose gaps need a longer jump range the
further you go from the start, where civilizations are more advanced. The map shows only what
your sensors have scanned around the systems you have visited; upgrade them to see further.
Planets and their moons may host civilizations: dock with them to trade gas and refuel, and at a
planet's shipyard repair your hull and upgrade your ship (moon outposts have none). Gas comes in three colours (red, green, blue) and five tiers; each
tier is worth ten times the one below, and a civilization refines every tier up to its tech level.
Your ship starts able to carry only tier 1: each level of the gas containment upgrade unlocks
the next tier.
Each star system produces one colour (cheap), consumes another (dear) and is neutral on the
third, so buy low in one system and sell high in another. A star's colour shows the gas its
system produces. Prices are fixed; markets hold limited
stock, which restocks once you jump out of the system. Sold gas is consumed.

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

Each new game is a random galaxy, saved in localStorage after every change, so a reload resumes
it; "New galaxy" on the galaxy map starts over. The HUD shows the galaxy's seed.

URL parameters: `?seed=42` pins the galaxy (such a game is neither loaded nor saved), `?speed=20`
speeds up in-system flight (the e2e tests use both).

Plans: [procedural generation](docs/procedural-generation.md).

## Deployment

`.github/workflows/deploy.yml` runs on every push and pull request: type check, lint, format
check, unit tests, build and e2e tests. On `main` it then publishes `dist/` to the `gh-pages`
branch. GitHub Pages serves that branch (Settings → Pages → Deploy from a branch → `gh-pages`,
root). Vite's `base` is `/space-trader/` to match the Pages URL.

## Module ownership

Rules (`src/game/`, no Pixi or DOM; ESLint forbids importing `pixi.js` here):

- `random.ts`: seeded random streams. Game rules never use `Math.random`.
- `galaxy.ts`: the endless galaxy, built lazily sector by sector from one seed (a continuous
  starfield grown cell by cell, range tiers), star system and planet generation, orbits, start
  position. `noise.ts`: the smooth noise fields behind its clouds and voids. See
  [the plan](docs/procedural-generation.md) for how range tiers are guaranteed.
  `GENERATOR_VERSION` names what a seed builds.
- `civilizations.ts`: civilization data and names. `resources.ts`: the gases (colour × tier)
  and the tier price ladder.
- `economy.ts`: each system's gas economy (demand and seeded base price per colour, shared by
  its planets) and the fixed prices derived from it.
- `market.ts`: the per-planet stocks rebuilt on each arrival, and the quotes a market shows.
- `trading.ts`: buying and selling gas. `shipyard.ts`: refuelling, repairs, upgrades and their
  prices. Every transaction returns a new `Ship` (a purchase also a new `Stock`) or a refusal
  reason (`result.ts`); ships and stocks are immutable.
- `ship.ts`: ship state, upgrade levels and the stats derived from them.
- `stars.ts`: star types, orbit zones and the planet and moon kinds each forms, belts, binary
  pairs and where their stars are at a given time.
- `exploration.ts`: fog of war: which systems the sensors have scanned around visited systems.
- `navigation.ts`: interstellar jumps (range, fuel, hull wear, and how long a jump takes).
- `flight.ts`: in-system motion: orbiting a planet and flying to another. The ship is always
  doing one or the other; it cannot stop at an arbitrary point.
- `state.ts`: the shape of one session's mutable state and the queries on it (current system,
  orbited planet, docked civilization).
- `save.ts`: the `SavedGame` stored between visits (the state without its galaxy, which the seed
  rebuilds) and the checks a stored save must pass.
- `snapshot.ts`: the `GameSnapshot` Svelte renders, built from the state.
- `gameController.ts`: one game session. Owns the mutable state, the `tick(dt)` simulation and
  every command the UI may issue, and publishes a new snapshot only when something discrete
  changes (never per frame).

Rendering (`src/render/`):

- `gameRuntime.ts`: the Pixi application and frame loop. Connects gestures to the camera rig
  and the controller, and redraws from controller state each frame. Holds no rules.
- `gestures.ts`: DOM-free gesture recognizer (tap, double tap, drag to pan, pinch or wheel to
  zoom), plus `attachGestures`, which feeds it the canvas's pointer and wheel events.
- `cameraRig.ts`: the camera of each view, the zoom gestures that switch views and their
  cooldown, and the camera reset when a button switches views.
- `camera.ts`: pure pan and zoom per view, its limits, and the zoom thresholds that switch
  between the system view and the galaxy map.
- `hitTest.ts`: which planet or star system a tap lands on.
- `draw/`: drawing of the starfield, the system view, the galaxy map and the ship.
- `galaxySystemsLayer.ts`: the galaxy map's systems, drawn around the screen and moved on pan
  instead of being rebuilt each frame.
- `viewport.ts`: pure world ↔ screen mapping. `palette.ts`: colours.

`src/urlOptions.ts` reads the `?seed` and `?speed` URL parameters into controller options.
`src/session.ts` decides which game a page load shows (pinned seed, saved game or a new random
galaxy), picks random seeds and writes saves to localStorage.

UI (`src/components/`): Svelte components render the snapshot and call controller commands.
`Hud.svelte` (gauges, controls, destinations), `JumpPanel.svelte` (galaxy map targets),
`StationDialog.svelte` (market and shipyard).

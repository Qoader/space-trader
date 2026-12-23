# Architecture

How the code is layered, why, and how the layering is enforced. The README's "Module
ownership" section says which module owns what.

## Where it started

Before this layout the code had three folders: `src/game/` (28 rule and session modules side by
side), `src/render/` and `src/components/`. ESLint kept Pixi out of `src/game/`, and nothing
else was enforced. A review found these problems:

- **`galaxy.ts` (774 lines) had seven jobs**: world model types, orbit maths, the Voronoi and
  Bridson starfield, star system generation, naming, star colour (HSL maths) and a bounded
  cache. It is the riskiest file to edit, because any change to a random draw reshuffles every
  galaxy, and it was the hardest to read.
- **Import cycles**: `galaxy.ts` ↔ `stars.ts` (types only), and through `galaxy.ts` the world
  model was tied to market and flight code.
- **Rules depending on the session**: `exploration.ts` (a pure fog-of-war rule) took the whole
  mutable `GameState`, so it could not be tested without a controller, and its test drove one.
- **Rules in the UI**: `StationDialog.svelte` computed repair and upgrade prices itself, by
  calling `shipyard.ts`.
- **The controller had two jobs**: running commands and the tick, and building or restoring
  session state.
- **Odd ownership**: `flight.ts` re-exported `ORBIT_GAP` from `galaxy.ts`; `session.ts` and
  `urlOptions.ts` (browser glue) sat next to `main.ts`.

## Approaches considered

### A. Classic horizontal layers

`core → domain → app → presentation (render, ui) → root`. Each layer may import only from the
layers below it. This is easy to explain and check, and it matches how the code already
behaved: rules never touch Pixi, and the controller is the only writer of state. On its own,
though, it leaves `domain/` as a flat folder of 25 files with no structure inside it.

### B. Ports and adapters (hexagonal)

The domain and the app sit at the centre and declare ports: a `SaveStore`, a frame clock and a
seed source. Pixi, Svelte and localStorage are adapters that plug into those ports. The
dependency rule is the same as A, but the app reaches the outside world only through
interfaces. `session.ts` already works this way (`SaveStore`, an injected `makeSeed`). A full
version would also wrap the frame loop and the renderer behind ports. For a single-client game
that is ceremony with no second adapter to justify it.

### C. Vertical feature slices

Folders by feature (`world/`, `trade/`, `travel/`, `ship/`), each holding its rules, its
session commands, its drawing and its components. Everything for a feature sits together.
But drawing the galaxy map needs world, travel and exploration at once, and the snapshot and
controller tie every feature together. The slices would leak into each other everywhere.

### D. Layers, with ordered slices inside the domain (chosen)

This is approach A, plus folders inside `domain/` that form their own chain:

```text
economy ← ship ← world ← trade
                       ← travel
```

`economy` and `ship` know nothing of the galaxy. `world` is generated from them: civilizations,
economies, and range tiers that follow engine ranges. `trade` and `travel` are rules played out
in the world. Cross-cutting views (the snapshot, the renderer) live in the layers above, where
they may use every slice. The hexagonal idea from B is kept where it already pays its way:
`SaveStore` and the injected seed source in `platform/session.ts`.

A strict variant of D, where the UI and renderer may import only `app/`, was rejected for now.
The renderer reads galaxy queries (`systemsNear`, `scannedNear`) every frame, and putting all of
them behind an app facade would double the API for little gain. See "Next steps".

## The layers

```text
root      main.ts, App.svelte, styles.css    composition root
ui        components/                         Svelte
platform  platform/                           browser: URL options, localStorage
render    render/                             Pixi
app       app/                                one session's state, commands, snapshot, save
domain    domain/{economy,ship,world,trade,travel}
core      core/                               no game knowledge
```

| Layer    | May import                | Packages  |
| -------- | ------------------------- | --------- |
| core     | nothing                   | none      |
| domain   | core                      | none      |
| app      | domain, core              | none      |
| render   | app, domain, core         | `pixi.js` |
| platform | app, core                 | none      |
| ui       | render, app, domain, core | `svelte`  |
| root     | everything                | `svelte`  |

Some modules are private to their folder: `world/starfield.ts`, `world/systemGeneration.ts`,
`world/blackHoles.ts`, `world/names.ts` and `world/starColor.ts`. The rest of the game reaches the world through
`galaxy.ts`, `system.ts`, `bodies.ts` and `stars.ts`.

## What changed

- `galaxy.ts` is split by responsibility:
  - `galaxy.ts`: the galaxy, its sector cache and queries.
  - `starfield.ts`: where the stars are.
  - `systemGeneration.ts`: what a system holds.
  - `bodies.ts`: planets, moons and orbits.
  - `system.ts`: `StarSystem` and queries on its bodies.
  - `names.ts` and `starColor.ts`.
  - `core/cache.ts` and `core/color.ts`.

  `generation.test.ts` pins what seeds 1 and 42 build. The split changed none of it.

- `exploration.ts` takes a domain `Survey` (galaxy, ship, visited ids) instead of `GameState`.
  `GameState` still satisfies it structurally, so callers did not change. The tests that need a
  controller moved to the controller tests, now `app/commands/*.test.ts`.
- `app/newGame.ts` builds new and restored session state. The controller only runs commands
  and the tick.
- `ship/shipyard.ts` builds `StationServices` (repair cost, fitted parts, parts for sale, hulls). The
  snapshot carries them, and `StationDialog.svelte` only renders them.
- `flight.ts` no longer re-exports `ORBIT_GAP` (owned by `world/bodies.ts`). `session.ts` and
  `urlOptions.ts` moved to `platform/`.

- The controller's commands are split by feature into `app/commands/` (travel, arrival,
  station, trade, shipyard, crew, outposts, combat), sharing one `CommandContext` (state,
  publish, events and reward bookkeeping). `gameController.ts` only composes them. Pure rules
  that had grown inside the controller moved down to the domain: `warpPose`
  (`travel/singularities.ts`), `battlePayout` (`travel/combat.ts`) and `purchaseReputation`
  (`politics/reputation.ts`).
- The controller's tests are split the same way, one file per command module
  (`app/commands/*.test.ts`), with shared helpers in `app/commands/testing.ts`.

## Enforcement

`src/architecture.test.ts` runs with the unit tests (`pnpm test:unit`, so also `pnpm verify` and
CI). It reads every `.ts` and `.svelte` file under `src` with TypeScript's import scanner, so
type-only imports, dynamic imports and re-exports all count. It then checks:

- every import against the layer table, the domain slice order, the internal modules and the
  packages each layer may use (tests may also use `vitest`, `typescript` and `node:*`);
- that every relative import resolves to a file and every file belongs to a layer, so a new top
  folder must be placed deliberately;
- that there are no import cycles (Tarjan's strongly connected components);
- that core, domain and app never touch browser globals or `Math.random`.

The checker also tests itself: fixture imports must be refused or allowed as expected.

ESLint repeats the cheapest of these rules (no Pixi or Svelte, no browser globals, no
`Math.random` in core, domain and app), so editors flag them as you type.

[dependency-cruiser](https://github.com/sverweij/dependency-cruiser) and
[eslint-plugin-boundaries](https://github.com/javierbrea/eslint-plugin-boundaries) could do the
same checks. A self-contained test was preferred: it adds no dependency (installs wait a week,
see `minimumReleaseAge`), it keeps the rules in one readable table, and it fails with messages
that name the fix.

### Changing the rules

Edit `LAYERS`, `DOMAIN_SLICES` or `INTERNAL` at the top of `src/architecture.test.ts`, and the
tables above. A failing import usually means the code belongs one layer down, or that data
should arrive through the snapshot instead of being computed above.

## Next steps

These are not done yet, roughly in order of value:

1. **A read-only state for the renderer.** `controller.state` is the mutable `GameState`, and
   the renderer could write to it. Expose `Readonly<GameState>` (deeply) to render, and keep
   mutation inside `app/`.
2. **Snapshot view models.** The snapshot's views live in `app/views/`, and the map selection
   is a flat `SelectionView`, but the snapshot still hands the UI domain objects (`StarSystem`
   in `JumpOption`, `Planet` in `orbiting`), and the UI still reads catalogs (`RESOURCES`,
   `STAR_TYPE_INFO`). Flat view models (name, label, flags) would let `ui` drop `domain` from
   its allowed imports.
3. **A map query port for the renderer.** Render calls `systemsNear` and `scannedNear` directly.
   An app-level `mapQueries(state)` would leave render depending on `app` and `core` only,
   which is the strict variant of D.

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
- In `App.svelte`, keep the session in `$state.raw`: a deep `$state` proxy would wrap the
  controller's mutable state, which the render loop reads and the controller mutates directly.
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
- Frame rates measured here are pessimistic: headless Chromium renders WebGL in software. The
  system view runs at ~28 fps, the galaxy map at ~15 (zoom 1) and ~9 (zoomed out). Caching the
  map as a texture (`cacheAsTexture`) made it slower here, not faster.
- Only the Chromium headless shell is installed:
  `pnpm exec playwright install chromium --only-shell`.

## Gameplay rules that surprise tests

- The player starts **orbiting** a planet whose civilization has a shipyard (`startingPlanet`),
  so "Dock" is available immediately.
- The ship is always orbiting a planet or flying to one (`ShipMode` has no idle state, flights
  have no point target). A jump arrives already orbiting the system's outermost planet
  (`outermostPlanet`, the last in `system.planets`; orbits grow outward).
- "Planet" in code means a planet or a moon. `system.planets` holds planets only (jumps arrive
  at the last one); iterate `systemBodies(system)` for everything the ship can orbit or dock at,
  and space planets with `planetExtent`, which includes their moons.
- A system may have two stars (`system.companion`): draw and reason about stars through
  `starsAt`, not `(0, 0)`. Belts (`system.belts`) are scenery, separate from `system.planets`.
- Planets move. A canvas tap lands on whatever planet is there at that moment; a tap on empty
  space, on a star, or on the planet the ship already orbits, does nothing. E2E tests tap the
  star at the centre: zoomed out on a phone the tap slop reaches the innermost orbit, so
  `planetAt` lets a tap on a star win over any planet farther from the tap.
- `flyToPlanet` is ignored in galaxy view.
- E2E wheel and tap gestures aim at the middle of the canvas. Keep HUD sheets clear of it on a
  phone: a taller jump panel once swallowed the wheel events and broke the zoom test.
- Canvas input uses DOM pointer events, not Pixi's (`src/render/gestures.ts`, unit-tested with
  fake timers): a pointer that moves more than 8 px pans instead of tapping. Zooming out past `SYSTEM_EXIT_ZOOM` opens the galaxy map, zooming in past
  `GALAXY_EXIT_ZOOM` returns to the system (`src/render/camera.ts`); after a switch, zoom cannot
  switch back for 400 ms, so e2e tests retry the wheel with `toPass()`.
- A single canvas tap acts after 250 ms (`DOUBLE_TAP_MS`), because a second tap close by makes
  it a double tap, which resets the camera instead. The canvas exposes the current zoom as
  `data-zoom` (`"1.00"` = whole view) for e2e tests.
- A jump is not instant: `jumpTo` spends fuel and hull at once, but the ship arrives
  `JUMP_SECONDS` of game time later (unit tests `tick` past it). The galaxy map stays open
  throughout and after arrival; selecting systems, "Back to system" and zoom are ignored
  while `state.jump` is set. The animation is drawn from `state.jump` in `draw/galaxyView.ts`.
- In-system flights are timed, not speed-based: `planFlight` (`src/game/flight.ts`) fixes a
  duration of 0.35–1 s from the distance (engine upgrades do not change it; `?speed=` divides it)
  and the ship follows an eased, slightly bowed curve. Orbiting modes carry a `phase`, so compare
  them with `toMatchObject`, not `toEqual`.
- Jumps wear the hull (`HULL_WEAR_PER_LIGHT_YEAR`) but never below 1.
- Shipyard upgrades need tech level ≥ next upgrade level. There are six (`UPGRADE_IDS`); adding
  one changes `Ship`, so bump `SAVE_VERSION`.
- Fog of war: the galaxy map shows details only for systems within sensor range of a visited
  system (`exploration.ts`). Sensor range always exceeds jump range, so the jump list and e2e
  tests that use it only ever see scanned systems.
- Trade goods are gases: `ResourceId` is colour + tier (`red1` … `blue5`), labelled
  "Red gas T1" in the UI, so e2e buttons read e.g. "Buy 1 Blue gas T1". Markets list only gases in
  stock or in the hold, and each planet stocks only tiers up to its tech level and never the
  system's consumed colour. The e2e trading test reads the produced colour from the market's demand labels (`demand-red` …)
  instead of hard-coding it, because every generator change moves seed 1's economy.
  Unit tests can use the produced colour's tier 1, which every civilization in the system sells.
- Each tier costs 10× the one below, and buying tier N needs gas containment level N − 1
  (`shipStats(ship).maxGasTier`); a new ship carries only tier 1.
- Stocks live only for the current system (`state.stocks`) and are rebuilt on each jump. Prices
  never move; selling never adds stock.
- Without `?seed=`, the app loads and saves its game in localStorage (`src/session.ts`). E2E
  tests that rely on a known galaxy pin the seed; Playwright gives every test a fresh context, so
  a test without a seed starts with nothing saved.
- Bump `GENERATOR_VERSION` (`galaxy.ts`) whenever a seed would build a different galaxy, and
  `SAVE_VERSION` (`save.ts`) whenever `SavedGame` or the `Ship` it holds changes shape: old saves
  are then discarded instead of pointing at systems that no longer exist.
- The galaxy is endless: there is no list of systems. Ask `systemsNear(galaxy, point, radius)`
  or `findSystem(galaxy, id)`; ids name their sector (`s3_-2_b1`: sector 3, −2, cluster system
  1; `e`/`n`/`u`/`d` instead of `b` for systems on the lane the sector owns toward its east,
  north, north-east or south-east neighbour). The start system is `s0_0_b0`, at the origin.
  Sectors are built lazily into a bounded cache, so a system object may be rebuilt: compare
  systems by id, not identity.
- Sectors are only an index: each holds one hub placed up to ±52 ly off its grid point, and
  lanes join hubs that are relative neighbours (plus some Gabriel links and the parent link
  toward the start), in any of eight directions. Clusters and lanes of neighbouring sectors
  depend on each other, so `buildSector` reads hubs and lanes from the galaxy's `hubs` and
  `lanes` caches. Keep `sectorMayReach` in step with how far a sector's systems can spread, or
  `systemsNear` will miss systems.
- Range tiers are tested, not just intended: `galaxy.test.ts` checks over several seeds that a
  ship with `RANGE_TIERS[k]` reaches every system of tier ≤ k, none beyond for tiers 0–1, and at
  most 5 % beyond for tiers 2–3. Reachability is argued in the comments of `MIN_SYSTEM_SPACING`,
  `LANE_STEP` and `CLUSTER_STEP` (every hop under 14 ly, plus 7.5 when a system gives way); keep
  them true if you change spacings. Leaks into a higher tier are allowed but kept rare: gaps stay
  near the middle of their lane (`GAP_DRIFT`), and corridor stars, which lead nowhere, give way
  to any system of another tier within jump range. Most leaks were corridor stars.
- Generation cost matters on a jump into unexplored space. Measure a cold
  `systemsNear(galaxy, far point, 60)`; it was about 25–65 ms on the dev VM. Lookups of hubs and
  lanes run thousands of times per sector: their caches use numeric keys and do not reorder on a
  hit.
- Generation draws from independent streams (`hashSeed(seed, 'sector' | 'lane' | 'system' |
'centre' | 'density', …)`), so a change to one sector's draws never moves another sector, but
  adding or removing a `random` call in `generateSystem` reshuffles every system (e.g. seed 1's
  starting civilization). The star tint is one `random.next()` draw; `starColorFor` turns it and
  the produced gas colour into the star colour once the economy exists.
- The galaxy map is centred on the system it opened on (the rig latches each view's origin when
  its camera resets) and draws only the systems on screen, into a layer redrawn only when the
  viewport changes.

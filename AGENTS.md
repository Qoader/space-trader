# Notes for agents

Read `README.md` first: its "Module ownership" section says which module owns what.

**Please add your own tips.** If something cost you time, add a short note to the matching
section before you finish. Fix or remove a tip that turns out to be wrong.

## UI

- The look is flat and quiet: one neutral ramp, hairline borders (`--line`), one primary button
  (light on dark) per context, no glows, gradients or idle animation. Tokens live at the top of
  `src/styles.css`; each component keeps its own styles in a scoped `<style>`. Every modal shares
  the `dialog` base rules there.
- Don't explain rules or mechanics in the UI (no "they admire…", "dock there to learn…", lead
  paragraphs): show figures and let players work it out.
- The galaxy map names no realm: a territory is a faint haze edged by a thin line in its faction's
  colour (broken while uncharted). No labels, crowns or war fronts.
- The galaxy seed is in the log; the HUD keeps a visually hidden `data-testid="seed"` for tests.
- Tones used everywhere (`.good`, `.bad`, `.gold`, `.empty`, the `standing-{id} .standing`
  colours) are global in `src/styles.css`; don't redefine them per component. A big dialog is a
  shell plus one component per part (`station/`, `battle/`); parts several tabs share are styled
  once in the shell as `.station :global(...)`. A child's scoped rule ties in specificity with
  such a rule, so make the child's selector one class stronger to override it.
- Prettier wraps markup, and Svelte drops the space before a `·` separator that starts an
  `{#if}` block ("White dwarf· 3 planets"): build such lines as one string expression.
- `overflow-x: auto` makes a strip scroll vertically too when a child pokes out by a pixel (the
  tabs' underline uses `margin-bottom: -1px`): pair it with `overflow-y: hidden`.
- `eslint` does not flag an undefined identifier in TypeScript and the build strips types, so a
  missing import builds fine and fails at run time: run `pnpm check` before screenshots.

## Checks

```bash
pnpm verify        # check, lint, format:check, test:unit, build
pnpm test:e2e      # Playwright; also runs in CI
```

- Vitest and the Vite build strip types without checking them. Only `pnpm check` type-checks.
- In `App.svelte`, keep the session in `$state.raw`: a deep `$state` proxy would wrap the
  controller's mutable state, which the render loop reads and the controller mutates directly.
- Vitest hides `console.log` from passing tests here: a throwaway probe test should write its
  findings to a file (outside the repo) instead.
- Prettier is enforced in CI (`pnpm format:check`). Run `pnpm format` before committing.
- `src/architecture.test.ts` enforces the layers (`docs/architecture.md`): core → domain → app →
  render/platform → ui → root, the domain slices economy → ship → world → trade/travel, and
  the modules internal to `domain/world/`. Type-only imports count too. A new top folder under
  `src/` fails the test until it is added to `LAYERS`.
- `domain/world/generation.test.ts` pins a digest of what seeds 1 and 42 build. A failure after
  a refactor means generation changed by accident. After a deliberate change, bump
  `GENERATOR_VERSION` and record the new digests (the failure prints them).

## Balance

- Gas is worth ten times more per tier, so every price and reward must grow about tenfold per
  tier or grade too (modules, advanced hulls, gifts, fines, bounties, stakes, outposts). Anything
  that grows slower is pocket change a tier later. `src/app/balance.test.ts` pins these rules.
- Passive income stays far below its price: a stake pays 0.1 % of its cost per jump, an outpost
  takes 75–135 jumps of its own output to pay back. Don't shorten these without a reason.
- Free gas (caches, derelicts, pirate wrecks) is capped at the region's tier (range tier + 1),
  never the ship's tank grade, or a big tank turns tier-0 space into a tier-5 mine.
- Standing and trader XP from sales are proportional to profit at the gas tier's price scale,
  rounded down and uncapped, so splitting a sale earns nothing extra. A per-action cap would make
  splitting pay again: keep new per-action rewards linear in volume, rounded down.
- Every arrival drifts each met faction's standing `DRIFT_PER_JUMP` (0.1) toward 0
  (`driftReputation`, no spillover), and a stake pays `stakeYield(reputation)` of its dividend:
  1 at Allied (80), 0 at the top of Neutral (15). Unit tests that jump see standings move by a
  tenth, and tests of dividends must set the standing (`totalDividends` takes the reputation).
- The pirates' empty-hold toll is a share of all the credits, not capped by region: kept on
  purpose (a rich captain should be able to afford to fight). Don't cap it.
- A system buys its own produced colour at `GLUT_SPREAD` (below any refinery's price), so there is
  no buy-low-sell-high inside one system.
- **Run the balance bot (`pnpm balance`, `balance/README.md`) only when the user explicitly asks
  for balance to be checked.** Never as part of verifying an ordinary change. Otherwise reason
  from the formulas and `src/app/balance.test.ts`. The bot plays badly on purpose: compare its
  strategies with each other and with the `trade` baseline (~200 cr/jump at tier 1), and treat a
  game that stalls (no route, no shipyard in reach) as a bot problem before blaming a formula.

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
- Check what listens on port 4173 before trusting e2e: a `vite preview` left running from an
  earlier session serves whatever is in `dist/`, and Playwright reuses it without building. Run
  `pnpm build` first, or the tests run against stale code.
- For screenshots, keep the script outside the repo (ESLint lints any `.mjs` at the root) and
  import Playwright by absolute path (`…/node_modules/@playwright/test/index.mjs`).
- The galaxy map's territory haze is drawn into a small texture (1/8 of the screen) and stretched
  back (`galaxySystemsLayer.ts`). Drawn straight to the screen, its overlapping translucent discs
  froze software WebGL: never fill large translucent shapes at full size on the map.
- Never give HUD elements an idle `infinite` CSS animation: the HUD sits over the WebGL canvas and
  a constant repaint cost the phone e2e jump test its 30 s budget (a spinning gear did).
- Only the Chromium headless shell is installed:
  `pnpm exec playwright install chromium --only-shell`.

## Gameplay rules that surprise tests

- The HUD credits figure rolls toward its value (a tween): e2e tests read the exact figure from
  the visually hidden `data-testid="credits"`, never from the rolling text.
- The controller queues one-off UI events in `state.fx` (sale, goal, discovery); the snapshot
  carries them, and sounds (`App.svelte`), particles (`gameRuntime.ts`) and `GaugeCues` play
  those with an id they have not seen. They are not saved. There are no notification popups
  (removed on purpose, with experience, ranks, the trade streak and market booms): don't add
  banners back for new events. The HUD message toast ("Orbiting X", "Sold 5 …") is gone too:
  `say()` now only sets a refusal reason, shown inside the station dialog (`state.message`);
  every success and outcome calls `say(null)`. Show outcomes in the HUD or a dialog instead.
- `GaugeCues` is a manual popover so it can draw above the modal station dialog (top layer); it
  is shown again on each cue to stay above dialogs opened since. Credits, hull and hold cues come
  from diffing snapshots (`cues.ts`), so every source shows without a new event; standing comes
  from the `favour` fx, which `shiftReputation` queues so the per-jump drift stays silent. Cues
  land on the element marked `data-cue` (`credits`, `hull`, `hold`, `hold-red1`, `favour`,
  `favour-r0_0`; several words allowed), looked up in an open dialog first, then the HUD: mark a
  figure in a new dialog the same way and its cues land there. `FX_KEPT`
  is 16 since `favour` events joined. Screenshots on the dev VM take
  hundreds of milliseconds, so a capture "250 ms" after an event may catch a fade already late.
- Contracts are posted per settlement and visit (`hashSeed(seed, 'contracts', planetId, jumps)`),
  computed once on docking into `state.offers` (never in the snapshot: `systemsNear` is costly)
  and cleared on arrival. Deadlines count jumps (`state.jumps`), not time. Destinations are
  inhabited systems of a tier the engine reaches, within three jump ranges.
- Refusing pirates or a patrol starts a battle (`state.battle`, `travel/combat.ts`) instead of
  resolving at once; the domain's `resolveEncounter` refuses that choice. A finished battle stays
  in the state with its `outcome` until `closeBattle`, so the dialog can show the result. Weapons
  are offered from their own stream (`hashSeed(seed, 'weapons', planetId)`), so adding the slot
  left every other shipyard offer unchanged.
- Encounters never happen on the first `QUIET_JUMPS` (2) arrivals, so e2e tests that jump once
  see no encounter dialog. While `state.encounter` is set, docking, flying and jumping are
  ignored. To see the dialog in a browser, edit the save's `encounter` and stub
  `Storage.prototype.setItem` before reloading: the page saves on `pagehide` and would overwrite it.
- Merchant traffic (`state.traffic`, `travel/traffic.ts`) is rolled on arrival (and for the start
  system) from `hashSeed(seed, 'traffic', systemId, jumps)`; seed 1's start system always has
  some. Hailing one (`hailVessel`, only while orbiting) sets a `vessel` encounter, so the
  encounter dialog, `encounterFoe` and `busy()` all apply. Attacking turns its power hostile
  before the fight starts (`raidReputation`), so a raid in a unit test seizes stakes at once. A
  vessel's foe is built from `hashSeed(seed, 'vessel', id)` (`vesselFoe`), so the ship drawn,
  the scan and the battle match. E2E tests tap the canvas's `data-vessel` point, retrying: the
  ship moves on between reading it and the tap.
- Vessels circle the system's centre (`vesselPose`, used by the drawing, `vesselAt` and the
  `data-vessel` probe) on orbit slot `i` of the traffic, `orbit.offset` beyond
  `systemOuterRadius` (and a binary's reach), always in sight. Keep the outermost slot inside the
  system view's `SYSTEM_VIEW_MARGIN` (70) or it leaves a phone's narrow screen. `orbitFor` takes
  as many draws as the old lanes (five), so the escort drawn after it stays put. They are the
  only ships drawn besides the captain's: the decorative patrols and pirates were removed on
  purpose; don't add ships that cannot be hailed.
- At or below `VENGEFUL_BELOW` (−60) a power's territory rolls `reprisalOnArrival` first (75 %),
  ahead of its patrol; the run is rolled in `combat.ts` (`hashSeed(seed, 'run', jumps)`), so
  `resolveEncounter` in the domain only tells the clean getaway.
- A power's patrols, hunters and merchants met in its space are built `hostilityGrade(standing)`
  grades above the region (`hostileGrades` in `app/foes.ts`, capped at `MAX_GRADE`); their
  bounties grow by `heavierReward`. A reprisal's bounty is raised as it turns up
  (`withHostileBounty`). Unit tests that drop a standing low see heavier foes in its space.
- A raid may draw a response (`raidResponse`, rolled from the vessel's id when the attack
  starts): it waits in `battle.response` and becomes `state.encounter` on `closeBattle`, unless
  the ship was shot down. Unit tests that raid and close a battle may therefore meet hunters.
- `state.infamy` grows by one per raid and fades `INFAMY_FADE` per arrival; from `HUNTED_FROM`
  (2) on, `hunterOnArrival` is rolled after the territory's encounters and before the chance
  one, and `encounterOnArrival` takes the infamy to thin out pirates.
- Seed 1's home power is at war with nobody; seed 2's is (two enemies), so tests and screenshots
  of letters of marque use seed 2 or search seeds. A raid under a letter adds no infamy and
  raises the issuer's standing by `MARQUE_FAVOUR` plus the raid's spillover (it is at war with
  the target), and the battle carries `prize` so `battlePrize` and the result can show it.
- Crew wages are paid on every arrival (`payCrew`), so unit tests that jump with a crew aboard
  lose credits; recruits are posted per settlement and visit (`hashSeed(seed, 'crew', planetId,
jumps)`) like contracts, and cleared on arrival. Seeds 3, 4, 10, 11 start with two recruits.
- Outposts produce lazily: `storedAt(outpost, jumps)` adds output since `asOf` up to the store's
  size, so changing `state.jumps` in a unit test is enough to fill one. Building is allowed only in
  systems with no civilization (refineries may stand there, but not on the same body).
- Unit tests that change `controller.state` directly must publish (e.g. `dismissMessage()`)
  before reading `getSnapshot()`, which is cached between commands.
- Salvage caches (`state.caches`, every system's, `cachesIn` picks one system's) are rolled on a
  system's first visit only and kept until collected, never at the arrival body (nor
  at the start planet of a new game), and collected when a flight arrives at their body. A unit
  or e2e test that flies somewhere may therefore gain credits or gas on the way.
- Career goals and achievements pay nothing: a sale's credits in unit tests are the sale price
  alone. Goals show only in the log (the "Log" button, `aria-label="Career"`), not in the HUD.
  There is no hint chip (removed on purpose, with the cache chip, the build archetypes and the
  galactic news): don't add them back. Only faction standing, an independent world's black market and
  a trader aboard raise sale prices
  (`saleBonusFor`, passed to `marketPrice`/`sell`); a fresh seed-1 game has neither.

- The player starts **orbiting** a planet whose civilization has a shipyard (`startingPlanet`),
  so "Dock" is available immediately.
- The ship is always orbiting a planet or flying to one (`ShipMode` has no idle state, flights
  have no point target). A jump arrives already orbiting the system's outermost planet
  (`outermostPlanet`, the last in `system.planets`; orbits grow outward).
- "Planet" in code means a planet or a moon. `system.planets` holds planets only (jumps arrive
  at the last one); iterate `systemBodies(system)` for everything the ship can orbit or dock at,
  and space planets with `planetExtent`, which includes their moons.
- Most systems are empty: `settlementAt` (`world/regions.ts`) gives the chance a system rolls
  civilizations: 45 % inside a realm, 2.5 % on its frontier, 0 in no man's land (which also gets
  no refinery). An inhabited one always gets at least one; the start system is always inhabited.
  Realm radii come from the starfield's noise (`nominalDensity`), never from grown stars: growing
  stars around far realms made a cold far query take over a second.
- Factions are realms (`r{ring}_{slot}`, the start's is `r0_0`). A faction claims inhabited systems
  nearest its capital (`claimOf`, which runs `systemsNear` over the realm: cached, but ~100 ms
  cold); its size comes from what it claims, and a realm with fewer than 5 settled bodies forms no
  faction. `factionOf` is null for independents; `territoryOf` and `localTerritory` are null
  outside every territory, so code that reads a faction must handle lawless space. The map works
  out at most one new territory shape per frame (`galaxySystemsLayer.ts`). About one
  system in six has no inhabited neighbour within tier 0's range, so tests that need a market
  next door should search for one rather than assume it.
- A system may have two stars (`system.companion`): draw and reason about stars through
  `starsAt`, not `(0, 0)`. Belts (`system.belts`) are scenery, separate from `system.planets`.
- Planets move. A canvas tap lands on whatever planet is there at that moment; a tap on empty
  space, on a star, or on the planet the ship already orbits, does nothing. E2E tests tap the
  star at the centre: zoomed out on a phone the tap slop reaches the innermost orbit, so
  `planetAt` lets a tap on a star win over any planet farther from the tap.
- `flyToPlanet` is ignored in galaxy view.
- The jump panel lists a scanned system's stations (`stationsIn`, `views/selection.ts`), naming
  services as the station dialog's tabs do: change a tab's condition there too.
- Selecting a system plans a route (`state.route`, `planRoute`); jumping toward a farther
  destination keeps it in `state.destination`, and arrival selects it again. A jump straight to
  the destination clears it, so e2e tests that jump once still see the jump panel close.
- E2E wheel and tap gestures aim at the middle of the canvas. Keep HUD sheets clear of it on a
  phone: a taller jump panel once swallowed the wheel events and broke the zoom test.
- Canvas input uses DOM pointer events, not Pixi's (`src/render/gestures.ts`, unit-tested with
  fake timers): a pointer that moves more than 8 px pans instead of tapping. Zooming out past `SYSTEM_EXIT_ZOOM` opens the galaxy map, zooming in past
  `GALAXY_EXIT_ZOOM` returns to the system (`src/render/camera.ts`); after a switch, zoom cannot
  switch back for 400 ms, so e2e tests retry the wheel with `toPass()`.
- A single canvas tap acts after 250 ms (`DOUBLE_TAP_MS`), because a second tap close by makes
  it a double tap, which resets the camera instead. The canvas exposes the current zoom as
  `data-zoom` (`"1.00"` = whole view) for e2e tests, `data-orbiting` (the orbited planet's id,
  empty in flight), and `data-target` (`"x,y"`, canvas pixels) for something to tap: the nearest
  system in jump range on the galaxy map, or a planet the ship does not orbit. The HUD has no
  planet or system lists and no "Galaxy map" button: tests tap `data-target` and zoom out with
  the wheel.
- A black hole is a system (`starType: 'blackHole'`) whose only body is the hole itself, a
  `Planet` of kind `singularity` at the centre (`orbitRadius` 0), so orbiting, arrival
  (`outermostPlanet`) and saves work unchanged. Code that assumes a star with planets (orbit
  zones, star colour after the produced gas, "at least two planets") must skip black holes.
  `system.twinId` names its twin, which leads back (`world/blackHoles.ts`: pairs within 3×3
  blocks of sectors, so a twin is found from its own block). Tests find one by filtering
  `systemsNear(galaxy, origin, 500)` on that star type.
- A black-hole dive is a jump with `warp: true` to `twinId`: it plays in the system view (the
  ship spirals in, then the screen whites out) for `WARP_SECONDS`, not on the galaxy map, and
  arrives through the same `arrive`. In Pixi, start each `arc` with a `moveTo`, or it is joined
  to the previous point by a line.
- `FX_KEPT` (16) is small: an arrival far from home can queue a dozen events (goals, standings), so a
  unit test that looks for one in `state.fx` should clear it just before.
- A jump is not instant: `jumpTo` returns at once, but the ship arrives
  `JUMP_SECONDS` of game time later (unit tests `tick` past it). The galaxy map stays open
  throughout and after arrival; selecting systems, "Back to system" and zoom are ignored
  while `state.jump` is set. The animation is drawn from `state.jump` in `draw/galaxyView.ts`.
- In-system flights are timed, not speed-based: `planFlight` (`src/domain/travel/flight.ts`) fixes a
  duration of 0.35–1 s from the distance (engine upgrades do not change it; `?speed=` divides it)
  and the ship follows an eased, slightly bowed curve. Orbiting modes carry a `phase`, so compare
  them with `toMatchObject`, not `toEqual`.
- There is no fuel and jumps do not wear the hull: jumps are limited only by range. The hull
  stat (and repairs) stay for later use.
- Ships are built from modules (`ship/modules.ts`): `ship.fitted` maps slot ids (`engine`, `armour`,
  `cargo`, `containment`, `sensors`, `weapon1`…, `shield1`…, `utility1`…) to `{ type, grade }`, and
  `ship.stored` holds spares (each `MODULE_BULK` cargo units, counted by `holdUsed`/`freeCargo`).
  The hull frame (`ship/hulls.ts`, `slotsOf`) decides which slots exist; core slots are never
  empty (removing refits stock, and stock modules are scrapped rather than stored). Read a core
  grade with `coreGrade(ship, 'engine')`, never `fitted.engine.grade` directly. Changing `Ship` or
  a slot id means bumping `SAVE_VERSION` with a migration.
- Shipyards sell from a catalogue (`catalogue`, `hashSeed(seed, 'modules', planetId, jumps)`,
  biased by the local doctrine), drawn afresh on every visit, one of each: a module bought goes
  into `state.soldOut` (by planet, `moduleKey`, cleared on arrival) and leaves the list.
  "Buy & fit" uses `bestSlotFor`. Seed 1's start yard sells, on the first visit, a Missile rack,
  a Pulse laser, an Afterburner, a Capacitor bank and a Targeting computer (Lance doctrine).
- Foes are loadouts too (`Foe.fitted`, `foeStats`), built by `buildFor(doctrine, grade)` from
  `hashSeed(seed, 'foe', jumps)`; `encounterFoe(state)` builds the very foe a fight would bring,
  so the pre-fight scan and the battle match. Battles keep each side's shield, charge, cooldowns,
  jam and knocked-out subsystems in `battle.you` / `battle.them`. A jam lasts one turn of the
  jammed side whatever it does; e2e tests that fire must brace when "Fire" is disabled (jammed,
  weapons knocked out, or every weapon reloading). `battleRound` refuses (returns the battle
  unchanged) a fire, overcharge or called shot with no ready weapon; the UI's figures come from
  `readyAttack` / `canFire` / `readyWeapons`, the volley's own helpers, so they cannot drift.
  A unit test that plants foe cooldowns must also set `intent`: it was rolled for the old ones.
- `RANGE_TIERS` has one tier per engine grade (`MAX_GRADE + 1`): changing `MAX_GRADE` changes the
  galaxy far out, so bump `GENERATOR_VERSION`, even though the digests of seeds 1 and 42 do not
  reach tier 5 and stay the same.
- Fog of war: the galaxy map shows details only for systems within sensor range of a visited
  system (`exploration.ts`). Sensor range always exceeds jump range, so the jump list and e2e
  tests that use it only ever see scanned systems.
- Only producing settlements (`civilization.produces`, about half) and refineries sell gas, and
  only the system's produced colour; consumer settlements sell nothing, refineries buy nothing.
  The start planet always produces. Refineries (`planet.refinery`) stand only on bodies with no
  civilization, so dock and market code goes through `marketAt(planet)`, never
  `planet.civilization` alone. Unit tests that need a refinery search seeds for one (about 10 %
  of start systems have one, e.g. seed 29). Producers and refineries are rolled by
  `settleIndustry`, after every other draw of `generateSystem`, so changing them leaves planets
  and civilizations in place (but still bump `GENERATOR_VERSION`).
- Trade goods are gases: `ResourceId` is colour + tier (`red1` … `blue5`), labelled
  "Red gas T1" in the UI, so e2e buttons read e.g. "Buy 1 Blue gas T1". Markets list only gases in
  stock or, at a settlement, in the hold, and each market stocks only the tier of its tech level (the start planet is tech level 1). The UI does not show a system's demand, so the e2e trading test
  trades the best-stocked tier 1 gas instead of hard-coding a colour, because every generator
  change moves seed 1's economy.
  Unit tests can buy the produced colour's tier 1 at the start planet (tech level 1); other
  markets of the start system may sell tier 2 instead.
- The ship's look (`ship.look`: hull, paint, accent) is cosmetic. Colours sell at every shipyard
  for one flat fee; each shipyard builds two or three hulls, drawn from
  `hashSeed(seed, 'hulls', planetId)` outside generation, so changing that list needs no
  `GENERATOR_VERSION` bump. E2E tests find buttons as "Hull paint Crimson", "Wedge hull",
  "Apply refit (150 cr)". New hull art goes in `render/draw/shipShapes.ts` (nose along +x).
- Each tier costs 10× the one below, and buying tier N (above 1) needs a grade-N containment part
  (`shipStats(ship).maxGasTier`); a new ship carries only tier 1.
- Stocks live only for the current system (`state.stocks`) and are rebuilt on each jump. Prices
  never move; selling never adds stock.
- Without `?seed=`, the app loads and saves its game in localStorage (`src/platform/session.ts`). E2E
  tests that rely on a known galaxy pin the seed; Playwright gives every test a fresh context, so
  a test without a seed starts with nothing saved.
- New saved state with a sensible default gets a migration in `MIGRATIONS` (`app/saveMigrations.ts`) along
  with the `SAVE_VERSION` bump, so players keep their game; a plain bump discards every save.
- Arriving in a territory not in `state.contacts` pays `firstContactReward` (a `contact` fx), so
  unit tests that jump into a new power's space gain credits. The start faction is contacted.
- The map shows rumoured realms only within `RUMOUR_RANGE` of visited systems: each new territory
  shape costs a `claimOf` scan (up to ~250 ms on the dev VM), and an unbounded zoomed-out view
  queued dozens and made mobile e2e time out.
- Relations between factions are fixed for the whole game (`relationBetween`, one roll per pair);
  political eras were removed on purpose.
- Independent settlements pay `BLACK_MARKET_BONUS` (+20 %) through `saleBonusFor`, so sale-price
  tests in lawless space see it. Outposts built in no man's land are `untapped` (+50 % output).
- Factions (`domain/politics/`) are computed from the galaxy, never stored in systems: an empty
  system may lie in a territory (`territoryOf`), but only claimed inhabited ones have a faction
  (`factionOf`). Reputation spills to neighbouring realms, so factions never visited can appear in
  `state.reputation`. Stakes (`Holding.factionId`) need Allied standing; turning hostile seizes them.
- Bump `GENERATOR_VERSION` (`domain/world/galaxy.ts`) whenever a seed would build a different galaxy, and
  `SAVE_VERSION` (`app/save.ts`) whenever `SavedGame` or the `Ship` it holds changes shape: old saves
  are then discarded instead of pointing at systems that no longer exist.
- The galaxy is endless: there is no list of systems. Ask `systemsNear(galaxy, point, radius)`
  or `findSystem(galaxy, id)`; ids name their sector (`s3_-2_b1`: sector 3, −2, star 1). The
  start system is `s0_0_b0`, at the origin.
  Sectors are built lazily into a bounded cache, so a system object may be rebuilt: compare
  systems by id, not identity.
- Sectors are only an index: each holds one hub placed up to ±52 ly off its grid point and owns
  the hub's Voronoi cell. There are no lanes: stars fill each cell continuously, grown (Bridson
  sampling) from the stars of a parent cell nearer the start, so building a far cell builds the
  chain of parents back to the start (linear: ~250 ms at 10 000 ly on the dev VM). Cells live in
  the galaxy's `cells` cache; `systemsNear` builds the cells whose hub is within `CELL_REACH` of
  the query.
- Range tiers are guaranteed by construction and tested: `galaxy.test.ts` checks over several
  seeds that a ship with `RANGE_TIERS[k]` reaches every system of tier ≤ k and none beyond.
  Every star lies within its tier's range of the star it grew from (reachability); a cell keeps
  `edgeMargin` from every non-parent cell's edge and checks crossings against its parent's stars
  (no leaks). A narrow cell squeezed between tiers may stay empty (~0.5 % of cells): a small void.
- Tier 0's range (22 ly) caps how sparse space can get near the start: a hop can never exceed it,
  so voids and borderlands only open up in outer tiers.
- Generation cost matters on a jump into unexplored space. Measure a cold
  `systemsNear(galaxy, far point, 60)`; it was about 30 ms on the dev VM. The hot loop is
  `spacingAt` (`starfield.ts`), which tests each candidate against every cell edge: edges are precomputed as linear
  functions (`edgeFunction`) to avoid square roots.
- Generation draws from independent streams (`hashSeed(seed, 'sector' | 'system' | 'centre', …)`
  and the noise fields of `noise.ts`). A change to one cell's draws moves the cells grown from it
  (its descendants away from the start), but
  adding or removing a `random` call in `generateSystem` (`systemGeneration.ts`) reshuffles every system (e.g. seed 1's
  starting civilization). The star tint is one `random.next()` draw; `starColorFor` turns it and
  the produced gas colour into the star colour once the economy exists.
- The galaxy map is centred on the system it opened on (the rig latches each view's origin when
  its camera resets) and draws only the systems on screen, into a layer redrawn only when the
  viewport changes.

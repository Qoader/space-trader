# Procedural generation plan

Status: step 1 done; steps 2–5 not started.

The galaxy has been generated from a seed since the start (`generateGalaxy`), but every player
got seed 1, the disc held a fixed 36 systems, and planet kinds ignored their orbit. This plan
makes each game a new galaxy, makes the galaxy endless, and gives star systems more structure.

## Findings that shaped the plan

- Reachability, measured over seeds 1–500 of the original generator (36 systems, disc of
  radius 100 ly, at least 9 ly apart), chaining jumps from the start system:

  | Jump range       | Seeds with unreachable systems                  |
  | ---------------- | ----------------------------------------------- |
  | 22 ly (new ship) | 500 / 500 (about 32 of 36 systems out of reach) |
  | 30 ly            | 499 / 500                                       |
  | 38 ly            | 348 / 500                                       |

  Range is `22 + 8 × engine level`, so 22, 30, 38, 46, 54 ly.

- Code that assumes a fixed list of systems: `navigation.jumpOptions`, `hitTest.systemAt`,
  `draw/galaxyView.drawSystems`, `startingPlanet`, `findSystem`, and the galaxy camera bounds
  (`gameRuntime.worldRadius`, from `galaxy.radius`).
- Any change to generation reshuffles every seed. That is accepted: tests and AGENTS.md notes
  that depend on seed 1 are updated with each step.

## Decisions

| Question        | Decision                                                                                                          |
| --------------- | ----------------------------------------------------------------------------------------------------------------- |
| Seed            | A new random seed per new galaxy; shown in the HUD. `?seed=` pins it.                                             |
| Reloads         | Auto-save to localStorage; a reload resumes. A "New galaxy" button starts over. `?seed=` neither loads nor saves. |
| Galaxy shape    | Endless plane of chunks; noise makes dense clusters and empty voids.                                              |
| Reachability    | Gated by range tiers: a core connected at 22 ly, then voids that need 30, 38, 46, 54 ly.                          |
| Distance reward | Civilization tech level rises with distance from the start.                                                       |
| Galaxy map      | Centred on the ship, with fog of war.                                                                             |
| Scan range      | A new "Sensors" shipyard upgrade sets how far around visited systems you can see.                                 |
| Star colour     | Hue still shows the produced gas; star type sets size, glow and planet count.                                     |
| System content  | Star types, planet kind by orbit zone, asteroid belts, binary stars, moons.                                       |
| Moons           | Reached by in-system flight only; may host a civilization with a market, never a shipyard.                        |

## Steps

### 1. New seed per galaxy, auto-save, "New galaxy" (done)

- `src/session.ts` (browser side) picks a seed with `crypto.getRandomValues` when the URL has
  none, so game rules still never call `Math.random`.
- `src/game/save.ts` turns the session state into a `SavedGame` (everything but the galaxy,
  which is rebuilt from its seed) and checks one read back. A save carries `SAVE_VERSION` and
  `GENERATOR_VERSION` (`galaxy.ts`); either one changing discards old saves, because the same
  seed would build a different galaxy.
- The app writes the save on every published snapshot (only discrete changes) and when the page
  is hidden. Game time is saved too, so orbits, flights and jumps resume where they were.
- The HUD shows the galaxy seed; the galaxy map offers "New galaxy", after a confirmation.

### 2. Endless galaxy of clusters

- Square chunks (about 60 ly) seeded with `hashSeed(seed, 'chunk', cx, cy)`; system ids such as
  `c3_-2_1` stay stable whichever chunks were generated first.
- A seeded noise value per chunk picks cluster or void. Inside a chunk, at most one system per
  jittered grid cell: spacing needs no cross-chunk checks, and bounded jitter caps the gap
  between neighbours, so a cluster is connected at 22 ly by construction.
- Void widths follow distance from the start: a ring reachable at 22 ly, then gaps needing
  30, 38, 46, 54 ly. A property test runs a breadth-first search over many seeds to prove each
  tier is reachable with its range.
- Tech level = ring tier ± 1, clamped to 1–5. The start chunk always holds a shipyard.
- `Galaxy` becomes `{ seed, systemsNear(pos, r), getSystem(id) }` with a bounded cache. Stubs
  (position, name, economy, star colour) are cheap; planets are generated on first use.
- Names: a larger syllable namer; rare duplicates are accepted (no global uniqueness set).
- Bump `GENERATOR_VERSION`.

### 3. Fog of war, Sensors upgrade, ship-centred map

- Saved state gains `visited` system ids. Systems within sensor range of a visited system are
  scanned (name and colour shown); the rest are dim dots.
- New `sensors` upgrade (tech-gated like the others), e.g. 15 ly + 10 per level. Bump
  `SAVE_VERSION` (the ship's upgrade record changes).
- The galaxy view is centred on the current system and shows a few jump ranges around it; the
  camera rig needs a centre offset instead of a disc around the origin.

### 4. Richer star systems

- Star types (red dwarf, yellow, blue giant, white dwarf) set star radius, glow, planet count and
  orbit spacing. Hue stays `starColorFor(producedColour, tint)`.
- Planet kind by orbit zone, scaled by star type: hot inside, habitable band in the middle,
  ice and gas giants outside. Civilizations follow the habitable band.
- Asteroid belts in their own `system.belts`, so `outermostPlanet`, tap tests and markets never
  see them.
- Binary stars orbit their barycentre; planets start outside the pair. E2E tests tap the centre,
  which becomes empty space between the stars: still a no-op tap.

### 5. Moons

- Planets gain `moons`; positions compose through the parent (`bodyPosition`).
- Flight targets, tap tests and orbit phases work on a shared `Body`. Markets are already keyed
  by id. Moon civilizations always have `hasShipyard: false`; jumps still arrive at the
  outermost planet, and `startingPlanet` considers planets only.

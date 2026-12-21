# Procedural generation plan

Status: all seven steps done.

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

- `src/platform/session.ts` (browser side) picks a seed with `crypto.getRandomValues` when the URL has
  none, so game rules still never call `Math.random`.
- `src/app/save.ts` turns the session state into a `SavedGame` (everything but the galaxy,
  which is rebuilt from its seed) and checks one read back. A save carries `SAVE_VERSION` and
  `GENERATOR_VERSION` (`galaxy.ts`); either one changing discards old saves, because the same
  seed would build a different galaxy.
- The app writes the save on every published snapshot (only discrete changes) and when the page
  is hidden. Game time is saved too, so orbits, flights and jumps resume where they were.
- The HUD shows the galaxy seed; the galaxy map offers "New galaxy", after a confirmation.

### 2. Endless galaxy of clusters (done)

The layout below was replaced by step 6, which keeps sectors, tiers and lazy generation but
no longer looks like a grid. As first built (now in `src/domain/world/starfield.ts`; the constants there carry the exact numbers):

- **Sectors.** The plane is a grid of 140 ly sectors. Each holds one cluster around its centre
  (jittered ±4 ly) and owns the lanes to its east and north neighbours. Ids name the sector:
  `s3_-2_b1` (cluster system 1 of sector 3, −2), `s3_-2_e4` / `s3_-2_n4` (lane stops).
- **Clusters and voids.** Smoothed per-sector noise sets a cluster's size: 1 system (a void)
  up to 29 lattice cells, 11 ly apart, grown from the centre as one 4-connected patch and turned
  a random angle. Neighbouring cells are under 14.3 ly apart, so a cluster is connected at 22 ly.
- **Lanes.** Systems strung 10–12.5 ly apart, bowed sideways, with one gap in the middle sized
  for the lane's range tier `t`: longer than `RANGE_TIERS[t − 1]`, at most `RANGE_TIERS[t]`.
  Every stop before the gap projects onto the lane's chord short of the gap's near side, every
  stop after it beyond the far side, and clusters reach at most 36.1 ly from their centre while
  a gap's near side is at least 37.6 ly out: nothing crosses a gap with a shorter hop.
- **Which lanes exist.** Each sector has a parent, a 4-neighbour nearer the start, and always
  keeps the lane to it; other lanes exist with 30 % chance. Neighbours without a lane are over
  56.5 ly apart, beyond any range. Parents never lie in a higher tier, so every tier connects
  back to the start.
- **Range tiers.** A sector's tier is `floor(distance in sectors / 2)`, capped at 4. A lane
  between tiers takes the higher one; a lane within a tier may be easier. `galaxy.test.ts`
  checks with a breadth-first search over several seeds that `RANGE_TIERS[k]` reaches every
  system of tier ≤ k and none beyond.
- **Tech.** Civilizations have tech level `1 + tier ± 1`, clamped to 1–5. The start system
  (`s0_0_b0`, in a cluster of at least 15 cells) always has a shipyard.
- **Industry.** Half the settlements produce (sell their system's gas); the rest only import.
  Refineries stand on bodies with no civilization (gas giants four times as likely): 40 % of
  empty systems have one or two independent ones, 10 % of inhabited systems one owned by a
  local civilization. An independent refinery's tech level is rolled like a civilization's.
  `settleIndustry` draws last in `generateSystem`, so it never moves anything else
  (`GENERATOR_VERSION` 8). The start planet always produces.
- **Lazy and bounded.** `Galaxy` is `{ seed, sectors }`: sectors are built on demand from the
  seed alone (order never matters) and cached, at most 256. Query with `systemsNear` and
  `findSystem`. Planets are generated with their sector; that costs ~60 ms for 81 sectors cold,
  under 1 ms warm, so no further laziness was needed.
- **Names** come from a syllable namer per system; duplicates are rare and accepted.
- **Map.** The galaxy map is centred on the system it opened on (110 ly fit the screen, pannable
  500 ly), draws only the systems on screen and moves that drawing on pan instead of rebuilding
  it. The jump panel is capped at 30 % of the screen height, since clusters put many systems in
  range.

### 3. Fog of war, Sensors upgrade, map range (done)

- `state.visited` holds the ids of the systems the ship has been to (saved; `SAVE_VERSION` 2).
  `src/domain/travel/exploration.ts` decides what is scanned: systems within the ship's current sensor
  range of a visited system. The range is the current one, so a sensor upgrade also reveals more
  around places already visited.
- New "Sensors" upgrade: 25 ly + 10 per level (25–65 ly), tech-gated like the others. The plan
  suggested 15 + 10; 25 keeps sensors beyond the jump range level for level, so every system in
  the jump list is scanned and has a name.
- The map draws unscanned systems as dim grey dots, without gas colour or civilization ring; a
  selected one reads "Unknown system". The systems layer redraws when `fogVersion` changes.
- The galaxy map zooms out to 0.35 (about 300 ly around its centre) and pans up to 1000 ly.

### 4. Richer star systems (done)

Rules in `src/domain/world/stars.ts`, generation in `generateSystem` (`systemGeneration.ts`, `GENERATOR_VERSION` 3):

- **Star types**: red dwarf (35 %), yellow star (35 %), blue giant (15 %), white dwarf (15 %).
  Each sets the star's radius, glow, planet count (2–4, 3–6, 4–7, 2–3), first orbit, orbit
  spacing and temperate band. The hue still shows the produced gas. The galaxy map's panel
  names the type of a scanned system ("Red dwarf pair · 3 planets").
- **Zones**: orbits inside the temperate band are hot (lava, desert, rocky), inside it temperate
  (ocean, rocky, desert), beyond it cold (ice, gas giant). Civilizations arise on 60 % of
  temperate planets and 12 % of the others. A big planet pushes its orbit out so neighbouring
  discs, and the first planet and its star, never touch.
- **Belts** (`system.belts`, at most two): rings of rocks in a gap between orbits wide enough to
  clear both planets. Only drawn; nothing orbits or docks there.
- **Binaries** (20 %): a companion of 0.5–0.8 the primary's radius, tinted after the same gas;
  the pair circles the barycentre at the centre (`starsAt`), and the first orbit starts 50 units
  beyond the pair's reach. The centre itself is empty space, so tapping it is still a no-op.

### 5. Moons (done)

- A moon is a `Planet` with `parentId` and `parentOrbit` (a copy of its planet's orbit), so
  `planetPosition` composes the two orbits and flight, orbiting, docking, markets and saves work
  on moons unchanged. Planets list their `moons`; `systemBodies(system)` lists both, and
  `findPlanet` finds either.
- Gas giants have 0–2 moons, other planets a 30 % chance of one, lava worlds none. Moon kinds
  follow their planet's zone. Moons orbit outside the ship's orbit around their planet, and the
  ship's orbit around a moon clears the planet's and the next moon's.
- A planet is spaced from its neighbours by its full reach, moons included (`planetExtent`). A
  planet pushed into the next zone by that spacing forms again for that zone.
- Moon civilizations (35 % in the temperate zone, 8 % elsewhere) trade but never have a
  shipyard. Jumps still arrive at the outermost planet; the start is always a planet.
- `GENERATOR_VERSION` 4. Wider systems zoom the system view out further, which brought the tap
  slop over the innermost orbit on phones: a tap on a star now wins over any farther planet.

### 6. Organic layout (done, replaced by step 7)

Clusters sat on a visible 140 ly grid, each a small rotated lattice, joined by straight east and
north lanes. Decisions: drop the grid look entirely (a graph of irregular hubs), keep every
system reachable but allow rare leaks into a higher tier, clusters as irregular blobs, lanes as
loose corridors. As built (`starfield.ts`, `GENERATOR_VERSION` 5):

- **Hubs.** Sectors remain the lazy index; each holds one hub up to ±52 ly off its grid point
  (the start hub is at the origin).
- **Links.** Hubs of neighbouring sectors (eight directions) are linked if they are relative
  neighbours (no third hub closer to both), which never cross and join every hub; Gabriel
  neighbours get a link with 60 % chance, and each hub keeps its parent link toward the start.
  Lane ids use `e`, `n`, `u` (north-east), `d` (south-east).
- **Clusters.** Grown from the hub by Bridson sampling (each star 8–13.5 ly from one already
  placed, sparser toward the rim) inside a lumpy outline of three random harmonics. A cluster's
  radius shrinks so two hubs in reach leave room between their clusters for a lane's gap.
- **Corridors.** A lane leaves from the cluster star facing the other hub. Its spine of stops
  (under 14 ly apart, gently bowed) has one gap near the middle, sized for the tier as before,
  and corridor stars scattered beside it.
- **Spacing and reachability.** A system crowding one ranked before it gives way (cluster star to
  a lane, lane stop to a hub or an earlier lane); whatever it led to is then within 21.5 ly of the
  survivor, so nothing is cut off. Corridor stars lead nowhere, so they also give way to any
  system of another tier within jump range.
- **Measured.** Over seeds 1–6: nothing unreachable; no leaks at tiers 0–1; at tiers 2–3, leaks
  reach 0–4 % of the higher-tier systems, where two lanes leaving one hub pass within 46 ly. A
  cold 300 ly view builds ~450–550 systems (was ~330) in 140–300 ms on the dev VM (was 55–80);
  a jump into unexplored space costs 25–65 ms (was 6–15).

### 7. Continuous starfield (done)

The web of clusters and corridors still read as pathways, and the map felt sparse. Decisions:
no pathways at all, a continuous starfield; tiers gated by sparse borderlands; about twice the
density. As built (`starfield.ts`, `core/noise.ts`, `GENERATOR_VERSION` 6):

- **Cells.** Each sector's hub (±52 ly off its grid point, the start's at the origin) owns its
  Voronoi cell. A cell's tier comes from its hub's distance to the start (280 ly per tier), so
  tier borders follow cell edges: irregular, never circles.
- **Growth.** A cell's stars grow (Bridson sampling) from the stars of a parent: a neighbouring
  cell whose hub is nearer the start (greedy routing on the Delaunay graph guarantees one), of the
  same tier first, then by shared edge length; the next candidate is tried if one seeds nothing.
  Every new star lies within its tier's jump range of the star it grew from, so every star is
  reachable. Only the start's cell starts from its hub.
- **Density.** Spacing follows value noise: clouds at 9 ly, thin regions at 0.68 × the tier's
  range, voids at 0.85 × (none within 70 ly of the start), and thinning within 70 ly of another
  tier. Tier 0's 22 ly range keeps the start region fairly even; outer tiers vary much more.
- **Gating.** A cell keeps clear of every non-parent cell's edge: half the minimum spacing
  between cells of one tier, half the lower tier's range plus 0.5 ly between tiers, so stars on
  either side are farther apart than that range. Toward its parent it checks the parent's stars
  directly: a crossing star lies beyond the lower tier's range of all of them and within its own
  tier's range of one. No leaks, checked over seeds 1–6.
- **Measured.** A 300 ly view near the start holds ~900–1,000 systems (was ~500). A jump into
  unexplored space builds in ~30 ms on the dev VM, a cold 300 ly view in 110–320 ms, a save
  10,000 ly out in ~250 ms (the chain of parents). About 0.5 % of cells, squeezed between tiers,
  stay empty.

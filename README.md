# Space Trader

Mobile-first 2D space trading game built with Svelte, PixiJS, Vite and TypeScript.

Fly your ship between the planets of a star system, then jump between star systems on the
endless galaxy map: clusters of stars joined by lanes, whose gaps need a longer jump range the
further you go from the start, where civilizations are more advanced. The map shows only what
your sensors have scanned around the systems you have visited; fit better ones to see further.
Planets and their moons may host civilizations: dock with them to trade gas, and at a
planet's shipyard repair your hull and buy modules for your ship (moon outposts have none).
Ships are built from modules. The hull frame decides the slots: every frame has an engine, hull
armour, cargo bay, gas containment and radar slot; frames differ in weapon, shield and utility
slots (the nimble Dart mounts one gun and no shield, the Corsair hunter two guns and two utility bays,
the Twin gunship three guns, the Saucer two shields, and the Bastion dreadnought, built only by
tech-4 yards, three guns and two shields with no dodge at all), base strength, dodge and cargo room. Each module has a grade from 0 (stock) to 5 and does
something outside battle, in battle, or both: the engine sets jump range and dodge, the radar
sensor range, aim and how much of an enemy ship it reads (weapons, the full loadout, then its
intent; a grade-4 radar or a targeting computer allows called shots, and a foe whose engine is
knocked out or whose hull is below a quarter can be boarded for its best module and half again the
bounty, at the risk of a harder answer if the party is repelled). Weapons deal damage of a type
(energy lasers and plasma, kinetic railguns, explosive missiles, ion cannons), shields are tuned
against some types (prism screens against energy and ion, deflectors against slugs and blasts,
phase shields against everything), and utilities add point defence, ECM, repair drones, targeting,
capacitors, afterburners or cargo pods. The "Ship" button opens the ship and cargo screen anywhere:
swap modules between slots and the hold (each spare module takes two cargo units), read the combat
profile, and see the crew aboard. Shipyards restock on every visit, one of each module (what you buy is gone until you come back
after a jump), at the grade of their tech level or one below, mostly those of the local power's doctrine,
and buy spare modules back for half. Gas comes in three colours (red, green, blue) and five tiers; each
tier is worth ten times the one below, and a market sells only the tier of its tech level, so
trading in more advanced markets needs better gas containment (the start planet sells tier 1).
Every settlement buys every gas, but only producers (those with a refinery) sell any: their
system's produced colour. The others live on imports. Refineries stand on otherwise empty
planets and moons, mostly in systems with no civilization (independent ones), rarely owned by
a civilization of their system: they sell the system's produced colour, usually cheaper than
any settlement, and buy nothing. A small orbiting station marks them.
Your ship starts able to carry only tier 1: a grade-N gas containment part carries tiers up to N.
Each star system produces one colour (cheap), consumes another (dear) and is neutral on the
third, so buy low in one system and sell high in another; a neutral colour sells for its
middling price but is never on sale there, and a system glutted with its own colour buys it back
for well under what even a refinery charges. A star's colour shows the gas its
system produces. Prices are fixed; markets hold limited
stock, which restocks once you jump out of the system. Sold gas is consumed.

A captain's career runs alongside: three goal tracks (Trade: lifetime profit, Explore: systems
visited, Frontier: distance from home) each reveal their next goal once one is reached; goals pay
nothing. Tap "Log" in the HUD to see goals, factions, achievements and your record, or to start over
in a new galaxy.

Settlements post delivery contracts: carry some gas to a settlement in another system within a
number of jumps, for a reward well above its market value. Up to three run at once; the HUD
tracks them, the galaxy map marks their destinations and the system view rings the
settlements that take the delivery. A contract that runs out of jumps is lost. About a quarter are rush
jobs: a tight deadline for 1.6× the reward.

Jumps are not always quiet. About a third of arrivals (never the first two) bring an
encounter: pirates who demand a cut of your cargo's value (pay, or fight them for a bounty), a derelict to salvage free gas from (its reactor may
blow), an ion storm, or a distress beacon that pays a reward or springs a trap. Hull plating
softens every hit; a hull that gives out gets you towed to safety for a quarter of your
credits and all your cargo.

The first visit to a system scatters salvage caches at some planets and moons (more in empty
systems); those left behind wait there for a later visit. Fly to the cyan glint to collect credits
or free gas.

Docking at a settlement teaches you its system's prices: selecting the system on the galaxy map
then lists what it pays, and gas in your hold shows the best price you know elsewhere.
Any system your sensors have scanned lists its settlements and refineries when selected: who
runs each, its tech level, the gas it sells, and what docking there offers (market, contracts,
crew, embassy, stakes, shipyard, black market).

Select a system beyond jump range and the map plots the route with the fewest jumps; "Jump
toward" takes the first hop, and the destination stays selected for the next one.

Producing settlements sell stakes in their refinery, in five levels, to captains their faction
counts as Allied: each pays a dividend on every jump you make, wherever you are (shown as +N/j
under your credits). Richer refineries cost more and pay more, but a stake is where a fortune is
parked, not made: it pays at most a thousandth of its price per jump (50 a jump on 50 000), and
only as much as the selling faction likes you: the full dividend while Allied, less as the
standing cools, nothing once it is back to Neutral. Fall to Hostile with that faction and it
seizes them all.

Achievements are one-off feats beside the career goals (a 500 cr sale, a rush delivery, three
stakes, a full stake…): each shows in the log once earned. They pay nothing.

Fights are short turn-based space battles between two loadouts. Each round you fire a volley
from every ready weapon (builds charge), brace (halves the next hits, restores shields, builds
more charge), unleash an overcharged volley that pierces shields once fully charged, make a called
shot that knocks out the enemy's weapons, shields or engine for two rounds, or try to flee; the foe
answers every round. Energy melts shields but glances off armour, slugs punch through armour but
miss nimble ships, missiles home in but fire every other round and fall to point defence, ion
strips shields and may jam the target's guns for a turn. Every power builds its warships to a
doctrine (Ironclad railgun gunships for militarists, Convoy missile freighters for merchants, Arc
ion saucers for scholars, Lance energy strikers for zealots, Raiders among pirates), with minor
variations; the radar scans the foe before you choose to fight and judges the odds. A win pays the
bounty, often salvaged gas, and sometimes a module pulled intact from the wreck; pirates near death
may flee for half of it. While every weapon reloads there is nothing to fire (no volley,
overcharge or called shot), and a foe in that spot braces instead; the Fire button counts only
the weapons that fire this round.

Merchant ships circle the star of every settled system beyond the outer planets: a power's freighters
(gas in the hold) and couriers (credits) in its own space, independent traders at independent
worlds, nobody in empty space. Tap one to hail it and read its purse, cargo and loadout, then let
it pass or turn pirate: demand part of its purse (a merchant that dares not fight you hands over
three fifths of it, the more readily the more you outgun it; one that does fights back), or open
fire. Either way it is a raid. Attacking a power's ship turns that power hostile at once, whatever it
thought of you, and every further attack costs more standing (its pact partners hear of it, its
enemies cheer). A merchant fights back weakly and breaks off sooner than pirates; taking it pays
its purse and hauls its cargo aboard, and the wreck seldom leaves a module intact. A raid where
the power has settlements to protect brings its warships about half the time (less often in its
empty systems, never outside its space) as soon as the fight is over. A power raided
until it is out for your blood (far below Hostile) sends hunters on most arrivals in its space:
warships tougher than its patrols, who offer no fine and never run. Fight them, or run
for it with a better engine; a failed run means the fight. A power you have turned hostile also sends
its merchants under escort, most of them once it is out for your blood: an escorted ship carries
half as much again, but fights like a warship a grade above the region and never breaks off. Its amnesty fee grows with the grudge.

Whatever the region's tier, a power that hates you builds every ship it sends in its space,
patrols, hunters and merchants alike, to a higher grade: one above the region once it is Hostile,
two once it is out for your blood (−60), three at −85 and below, up to the highest grade there is.
Their bounties and fines grow tenfold per grade, like the gas.

Every raid, whoever flew the ship, also adds to your infamy, which fades a point every twenty
jumps. Once your name is known, bounty hunters come for it on arrival anywhere, lawless space
included, more often the worse it is: tough raider frames that fight to the end. Pirates, on the
other hand, let a known corsair pass more often. The log shows your raids, plunder and infamy.
A fixer in an independent world's cantina wipes your name off the hunters' lists, for a fee that
grows with your infamy and the region's wealth.

A power at war sells letters of marque against its enemies at its embassy. For thirty jumps,
raids on that enemy's merchants are a privateer's: they make no pirate's name, the issuer pays a
prize of half the plunder on top and likes you better for each one. The enemy hates you just
the same. The HUD lists the letters held beside contracts and bounties.

Settlement cantinas have officers for hire, one per role: a pilot (escape and dodge), a gunner
(attack), an engineer (shields, and hull patched after every jump), a trader (sale prices) and a
scout (more credits from salvage caches). Each learns on the job (the trader from
profitable sales, the gunner from battles, the pilot from jumps and escapes, the engineer from
damage weathered, the scout from new systems) and climbs five levels, raising both their bonus
and their wage. Wages are paid on every jump; a crew member you cannot pay walks off.

Build your own refinery outposts on empty planets and moons of systems no civilization lives in;
in no man's land the fields are untapped and an outpost refines half as much again.
An outpost refines its system's produced gas on every jump you make, wherever you are, into a
store it keeps until you fly back to collect it (for free) into your hold. It refines the tier of
its region's settlements (one above the range tier), and upgrades (five levels) raise its output
and its storage. An outpost is priced by what it refines: it takes some 75–135 jumps of output to
pay for itself. The map marks systems with your outposts with an amber square.

Black holes are systems of their own: nothing but the hole, which the ship orbits on arrival.
Sensors mark them on the map as a dark core in a violet ring. They come in twins, 280–400 ly
apart (never in the start sector): diving into one drags the ship down a spiral into the event
horizon and out of its twin, and diving into the twin brings it back, so a dive never strands the
ship, whatever region it lands in. Each dive costs some hull to tidal forces. Once you have been through both twins, the map
joins them with a violet thread.

The HUD's gauges show what changed without a word, and the shape and colour of what moves say
what it was. Gold coins fly from the ship into the credits for a gain and red ones tumble out
for a loss, more for a bigger share of your fortune; loaded gas flies into the hold as square
cells of its own colour; diamonds in a faction's colour fly to its emblem when its standing rises
and fall from it when it drops (a gain wins when both happen at once). A hit outside battle
reddens the edges of the screen, flushes the ship red and shakes the hull figure. While docked,
the cues land on the station's own figures (its wallet, the gas's row). A fading hairline under
the figure that changed lingers a few seconds for a glance that comes late.

Settlements post bounties, militarist factions most often: a named pirate captain hiding in a
system a few jumps away. Hunt one (two at a time) and the map marks the hideout with a red
crosshair; arriving there brings the captain out for a fight to the end against a tougher foe.
A win pays the bounty, far more than ordinary pirates, and raises your standing with the faction
that posted it. A bounty lapses after a number of jumps.

Factions hold realms, homelands scattered on rings around the start and sized to the local star
density: a minor power holds 5–10 settled worlds, a regional power 10–20, a great power 20–50,
claimed nearest its capital first.
The galaxy map tints each realm with a faint haze of its
faction's colour, edged by a thin line of the same colour (fainter and broken for realms only
rumoured); it names none of them. Settlements a faction does not claim are
independent: no patrol protects them, so pirates prowl there (a broken ring on the map), but their black markets pay 20% more for imports. Between realms lies no man's land: stars and planets, but no settlement and no
refinery, a quiet place for your own outposts, with only the odd pirate to meet. Neighbouring
factions are at war, bound by a pact or indifferent. Your standing with each runs from Hostile to
Allied: profitable sales, deliveries, modules bought and the deed a faction's ethos favours (trade,
fighting pirates in its space, charting its systems, its contracts) raise it, and every change
spills over: half to its pact partners, minus half to its enemies. Standing fades toward Neutral by a point every ten jumps, warm or cold: favour must be kept up,
and grudges are forgotten. Better standing pays more for
imports, posts richer contracts and discounts modules; a hostile faction bans you from docking until
you pay an amnesty fee. Allies send escorts: pirates rarely trouble you in their space. In the space of a faction at
war, an arrival may land in a border skirmish: join its patrol against the enemy's raider for a
reward and standing (the enemy's foes like you better too), or slip away. Only
allies may buy refinery stakes, and a faction you turn hostile to seizes every stake it sold you.
Wars and pacts are fixed: they never change during a game. Every faction settlement has an embassy: it shows the power's
standing, size and wars and pacts, and takes gifts that buy standing, dearer the warmer it is. The first time you enter a power's territory its envoys pay for your star charts (first contact,
richer further out).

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

## Balance bot

`balance/` holds a bot that plays the game through the game controller to measure the economy
(`pnpm balance`). It is not part of the test suite or CI; see [balance/README.md](balance/README.md),
and run it only when balance is to be checked.

## Module ownership

The code is layered; `src/architecture.test.ts` enforces it and
[docs/architecture.md](docs/architecture.md) explains it. Each layer may use only the layers
below it:

```text
root      main.ts, App.svelte, styles.css    composition root
ui        components/                         Svelte: renders snapshots, calls commands
platform  platform/                           browser: URL options, localStorage
render    render/                             Pixi: draws state, turns gestures into commands
app       app/                                one session: state, controller, snapshot, save
domain    domain/{economy,ship,world,trade,travel,career,politics}   game rules
core      core/                               helpers with no game knowledge
```

Core (`src/core/`):

- `random.ts`: seeded random streams. Game rules never use `Math.random`. `noise.ts`: smooth
  noise fields. `vector.ts`, `result.ts` (success or refusal reason), `cache.ts` (bounded
  caches), `color.ts` (HSL to RGB), `math.ts` (`roundTo`, for prices ending in 0 or 5).

Domain (`src/domain/`, no Pixi, DOM or session state). Its slices form a chain: `economy` and
`ship` know nothing of the galaxy, `world` is generated from them, `trade` and `travel` are
played out in the world.

- `economy/resources.ts`: the gases (colour × tier), the tier price ladder, and a region's
  gas tier and price scale (`gasTierAt`, `priceScaleAt`).
  `economy/civilizations.ts`: civilization data and names. `economy/refineries.ts`: refineries
  (owner, tech level, price factor) and their prices. `economy/investments.ts`: refinery stakes, their cost and
  dividends, scaled by the standing with the selling faction (`stakeYield`). `economy/economy.ts`: each system's
  gas economy (demand and seeded base price per colour, shared by its planets) and the fixed
  prices derived from it.
- `ship/ship.ts`: ship state (fitted and stored modules) and the stats a loadout adds up to
  (`loadoutStats`, shared with foes). `ship/modules.ts`: module types, names, prices, damage
  types. `ship/armaments.ts`: weapon and shield specs. `ship/moduleStats.ts`: what each module
  does per grade, and the facts shipyard cards show. `ship/hulls.ts`: hull frames (stats, slot layout) and refit
  costs. `ship/fitting.ts`: moving modules between slots and the hold, hull swaps.
  `ship/doctrines.ts`: how each power builds warships (`buildFor`).
  `ship/appearance.ts`: hull shape ids and paint swatches. `ship/shipyard.ts`:
  repairs, module catalogues, buying and selling, refits and what a station offers.
- `world/galaxy.ts`: the endless galaxy, its sector cache and queries (`systemsNear`,
  `findSystem`, start position). `GENERATOR_VERSION` names what a seed builds;
  `generation.test.ts` records it.
  - `world/bodies.ts`: planets and moons, their orbits and positions.
    `world/system.ts`: the `StarSystem` and queries on its bodies.
  - `world/stars.ts`: star types, orbit zones and the planet and moon kinds each forms, belts,
    binary pairs and where their stars are at a given time.
  - Internal to `world/`: `starfield.ts` (where stars are: the continuous starfield grown cell
    by cell, range tiers; see [the plan](docs/procedural-generation.md)),
    `systemGeneration.ts` (what a system holds, star or black hole), `blackHoles.ts` (which
    stars are black holes, and their twins), `names.ts`, `starColor.ts`.
- `trade/market.ts`: the `Market` on a body (a settlement or a refinery), the per-planet
  stocks rebuilt on each arrival, its prices and the quotes it shows. `trade/trading.ts`: buying and selling gas. `trade/contracts.ts`: delivery contracts (which a settlement posts on each visit,
  their rewards, deadlines and delivery).
- `world/regions.ts`: realms (homelands laid out on rings around the start, sized to the star
  density), their frontiers and the no man's land between them; generation asks it how likely a
  system is to be settled.
- `politics/factions.ts`: the faction of each realm, its name, ethos, the systems it claims
  (nearest its capital, up to its size) and relations between neighbours.
  `politics/territory.ts`: a faction's territory (a smooth field around its claimed systems, which
  independents push back), its outline for the map, and what kind of space a system lies in.
  `politics/marque.ts`: letters of marque, a power's commission to raid its enemy's shipping.
  `politics/reputation.ts`: the captain's standing with each faction, its perks, spillover and
  its drift toward neutral on every jump.
- `crew/crew.ts`: crew roles, recruits posted per settlement and visit, levels and training,
  the bonus a crew gives and its wages.
- `trade/outposts.ts`: the captain's refinery outposts: where they may stand, what they refine
  per jump, their store, upgrades and collection.
- `career/career.ts`: the captain's career: lifetime stats, the three goal tracks. Depends on no other slice: the controller feeds it.
- `travel/caches.ts`: salvage caches: where they lie after the first visit and what collecting one gives.
- `travel/combat.ts`: space battles between loadouts: hit chances and damage types
  (`landShot`), the round (your action, the foe's answer), boarding and the payout.
  `travel/foes.ts`: the ships fought, built to a doctrine and scaled to a tier.
  `travel/loot.ts`: what a won fight brings aboard. `travel/intel.ts`: what the radar reads of a
  foe, how well a weapon suits the target, the `matchup` odds before a fight, and how readily a merchant yields to a demand
  (`yieldChance`).
- `travel/singularities.ts`: diving into black holes: how long it takes, what it costs.
- `travel/bounties.ts`: wanted pirate captains: which settlement posts one, where they hide,
  the reward and the deadline.
- `travel/traffic.ts`: the merchant ships in a system on each visit (who flies them, what
  they carry, their orbits round the star), which a captain turned pirate may attack.
  `vesselPose` is where one is at a given time, for drawing, tapping and e2e probes alike.
- `travel/infamy.ts`: the captain's notoriety for raiding: how it grows and fades, the bounty
  hunters it draws and the pirates it keeps away.
- `travel/encounters.ts`: what the ship may meet on arrival (pirates, derelicts, storms,
  beacons, patrols, skirmishes) and the odds. `travel/encounterOutcomes.ts`: how each choice
  plays out, including the rescue when the hull fails.
- `travel/route.ts`: the fewest-jumps route to a far system (breadth-first over the systems in a
  corridor), so the map can plot it and jump toward it hop by hop.
- `travel/navigation.ts`: interstellar jumps (range, and how long a jump
  takes). `travel/flight.ts`: in-system motion: orbiting a planet and flying to another; the
  ship is always doing one or the other. `travel/exploration.ts`: fog of war: which systems the
  sensors have scanned around visited systems.

Every transaction returns a new `Ship` (a purchase also a new `Stock`) or a refusal reason;
ships and stocks are immutable.

App (`src/app/`):

- `state.ts`: the shape of one session's mutable state and the queries on it (current system,
  orbited planet, docked market). `local.ts`: what the current system means for the captain
  (local faction and territory, standing, sale bonus, the shipyard's doctrine and prices).
  `foes.ts`: the foe the current encounter would bring to a fight. `newGame.ts`: the state of a new game, or of a stored
  game checked against its galaxy.
- `save.ts`: the `SavedGame` stored between visits (the state without its galaxy, which the seed
  rebuilds), written and read back. `saveMigrations.ts` upgrades older saves one version at a
  time; `saveChecks.ts` holds the shape checks a stored save must pass.
- `warmup.ts`: works out, a frame at a time, the faction claims around the ship, so commands
  never stall on a cold one.
- `snapshot.ts`: the `GameSnapshot` Svelte renders, composed from the view models in `views/`,
  one module per feature: `factions.ts` (standing, territory, embassy, kinds of space),
  `selection.ts` (the system selected on the map, as far as the captain knows it), `station.ts`
  (quotes, services, stakes, best known prices), `jobs.ts` (contracts and bounties), `crew.ts`,
  `outposts.ts` and `career.ts` (goals, stats, achievements).
- `gameController.ts`: one game session. Owns the mutable state, composes the commands the UI
  may issue, and publishes a new snapshot only when something discrete changes (never per
  frame).
- `commands/`: the controller's commands, one module per feature. `context.ts` holds what they
  share: the state, publishing, refusals (`say`), UI events (`fx`) and the bookkeeping that
  follows a deed (career, achievements, standing, crew training). `travel.ts` (the `tick(dt)`
  clock, flights, jumps, dives, the map), `arrival.ts` (everything that happens on arrival),
  `station.ts` (docking, gifts, fines, stakes), `trade.ts` (gas, contracts, bounties),
  `shipyard.ts` (repairs, modules, refits), `crew.ts`, `outposts.ts`, `combat.ts` (encounters
  and battles). Each has its test beside it, driving a whole controller; `testing.ts` holds
  their shared helpers.

Rendering (`src/render/`):

- `gameRuntime.ts`: the Pixi application and frame loop. Connects gestures to the camera rig
  and the controller, and redraws from controller state each frame. Holds no rules.
  `eventBursts.ts`: the particle bursts the controller's events set off at the ship.
  `canvasProbes.ts`: the `data-*` attributes e2e tests read off the canvas.
- `gestures.ts`: DOM-free gesture recognizer (tap, double tap, drag to pan, pinch or wheel to
  zoom), plus `attachGestures`, which feeds it the canvas's pointer and wheel events.
- `cameraRig.ts`: the camera of each view, the zoom gestures that switch views and their
  cooldown, and the camera reset when a button switches views.
- `camera.ts`: pure pan and zoom per view, its limits, and the zoom thresholds that switch
  between the system view and the galaxy map.
- `hitTest.ts`: which planet, merchant ship or star system a tap lands on.
- `draw/`: drawing of the starfield, the system view, the galaxy map and the ship. The map is
  drawn in three parts: `galaxyView.ts` (overlays: jump range, route, job markers, the jump
  under way), `galaxySystems.ts` (the systems) and `territories.ts` (realms' haze and borders).
  `draw/shipShapes.ts` holds each hull as data (polygons, ellipses, drive nozzles), drawn both
  by Pixi (`draw/ship.ts`) and as SVG by the shipyard preview (`components/ShipPreview.svelte`).
- `galaxySystemsLayer.ts`: the galaxy map's systems, drawn around the screen and moved on pan
  instead of being rebuilt each frame.
- `draw/traffic.ts`: the merchant ships of `state.traffic` on their orbits; `hitTest.ts`'s
  `vesselAt` finds the one a tap hails. They are the only ships drawn besides the captain's: no
  decorative ones.
- `particles.ts`: decorative particles of the system view (engine exhaust, bursts for caches,
  profitable sales, goals, bad outcomes and arrivals), in world coordinates.
- `viewport.ts`: pure world ↔ screen mapping. `palette.ts`: colours.

Platform (`src/platform/`): `sound.ts` synthesizes the sound effects with WebAudio (no audio
files) and remembers muting; `soundCues.ts` picks the sound each new event, docking or encounter in a snapshot makes, and `App.svelte` plays them. `urlOptions.ts` reads the `?seed` and `?speed` URL parameters into
controller options. `session.ts` decides which game a page load shows (pinned seed, saved game
or a new random galaxy), picks random seeds and writes saves to localStorage.

UI (`src/components/`): Svelte components render the snapshot and call controller commands.
Figures go through `format.ts` (`fmt`: rounded, with thousands separators; `pct`).
`Hud.svelte` (the title bar, composed with `hud/`: readouts, jobs under way, and the ship controls with the outpost card), `JumpPanel.svelte` (galaxy map targets),
`StationDialog.svelte` (a docked station: its tabs and notices live in `station/`), `ShipPanel.svelte` (ship and cargo screen, with its slot drawers, profile and hold in `ship/`),
`ModuleIcon.svelte` (module illustrations), `BattleDialog.svelte` (a fight, composed from
`battle/`: the arena and its round playback, the bars, the radar scan, the actions and the result)
and `FoeScan.svelte` (the radar's scan before a fight), `CareerPanel.svelte` (goals, stats,
achievements), `GaugeCues.svelte` (wordless cues on the HUD's gauges, worked out by `cues.ts` from
one snapshot to the next: motes fly into a gauge for a gain and fall out of it for a loss, in gold
for credits, the gas's colour for cargo and the faction's colour for standing; a hit outside
battle reddens the screen's edges). The game shows no notification popups: an event is heard (sounds),
seen in the system view (particles) or, for an encounter's outcome, told in the status toast.

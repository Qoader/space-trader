/**
 * A balance bot: plays the game through the real game controller with a simple strategy and
 * records how credits and gear grow per jump. It exists to measure the economy (how fast a captain
 * progresses, and whether some strategy earns far more than plain trading), not to play well:
 * compare strategies against each other and against `trade`, never read its numbers as what a
 * good player would earn.
 *
 * Run it only through `pnpm balance` (see balance/README.md), and only when asked to check balance.
 */
import { createGameController } from '../src/app/gameController';
import { currentSystem, dockedAt } from '../src/app/state';
import { doctrineOf, localFaction, modulesForSale } from '../src/app/local';
import { encounterFoe } from '../src/app/foes';
import { createRandom } from '../src/core/random';
import { MAX_STAKE, stakeCost, totalDividends } from '../src/domain/economy/investments';
import { RESOURCES, type ResourceId } from '../src/domain/economy/resources';
import { factionOf } from '../src/domain/politics/factions';
import { reputationWith, standingFor } from '../src/domain/politics/reputation';
import { MODULES } from '../src/domain/ship/modules';
import { coreGrade, freeCargo, shipStats } from '../src/domain/ship/ship';
import { catalogue } from '../src/domain/ship/shipyard';
import { MAX_OUTPOST_LEVEL, outpostCost, siteProblem } from '../src/domain/trade/outposts';
import { marketAt, marketPrice } from '../src/domain/trade/market';
import { matchup } from '../src/domain/travel/intel';
import { JUMP_SECONDS } from '../src/domain/travel/navigation';
import { planRoute } from '../src/domain/travel/route';
import { findSystem, systemsNear } from '../src/domain/world/galaxy';
import { systemBodies, type StarSystem } from '../src/domain/world/system';

/** What the bot does besides buying gas where it is and selling it where it pays. */
export type Strategy = {
  /** Takes every contract it can carry and flies them to their destination first. */
  contracts?: boolean;
  /** Buys refinery stakes wherever it is Allied. */
  stakes?: boolean;
  /** Sells one unit at a time: tests that splitting sales earns no extra standing. */
  splitSales?: boolean;
  /** Builds and upgrades outposts in empty systems, and collects them when passing. */
  outposts?: boolean;
  /** Seeks out shipyards that sell a better tank, hold or drive it can afford. */
  shop?: boolean;
  /** Fights pirates, bounties and skirmishes the radar calls even or favourable; buys guns. */
  fight?: boolean;
  /** Never trades: hops between empty systems sweeping salvage caches. */
  scavenge?: boolean;
  /** Starts in space of this range tier with a drive to roam it (and 1 000 cr). */
  startTier?: number;
};

export const STRATEGIES: Record<string, Strategy> = {
  /** The baseline: greedy trading, nothing else. Every other strategy is judged against it. */
  trade: {},
  contracts: { contracts: true },
  shop: { shop: true },
  shopContracts: { shop: true, contracts: true },
  fight: { shop: true, fight: true },
  stakes: { shop: true, contracts: true, stakes: true, splitSales: true },
  outposts: { shop: true, contracts: true, outposts: true },
  scavenge0: { scavenge: true },
  scavenge1: { scavenge: true, startTier: 1 },
  scavenge2: { scavenge: true, startTier: 2 }
};

/** Where credits came from and went, in total over the run. */
export type Income = {
  /** Gas sold minus gas bought. */
  trade: number;
  contracts: number;
  dividends: number;
  /** Salvage caches swept (scavenging only). */
  caches: number;
  /** Bounties and wreck credits won, minus rescue fees for fights lost. */
  fights: number;
  /** Pirate tolls and patrol fines paid. */
  tolls: number;
  repairs: number;
  /** Modules, stakes and outposts bought. */
  spent: number;
};

/** The state of the run at one jump. */
export type Checkpoint = {
  jumps: number;
  credits: number;
  /** Highest gas tier the ship carries, and its core module grades. */
  gasTier: number;
  engine: number;
  cargo: number;
  armour: number;
  /** Range tier of the system the ship is in. */
  systemTier: number;
  dividendPerJump: number;
  stakes: number;
  outposts: number[];
  alliedFactions: number;
  income: Income;
};

export type Report = {
  strategy: string;
  seed: number;
  checkpoints: Checkpoint[];
  battles: Record<string, number>;
  /** Encounters the bot could not settle its usual way (a fine it could not pay, say). */
  forced: Record<string, number>;
  /** Set when the bot stopped early: no system to jump to, or an error. */
  stopped: string | null;
};

const CHECKPOINTS = [10, 25, 50, 100, 150, 200, 300, 400, 500, 750, 1000];

/** Plays `jumps` jumps of a new game of `seed` with `strategy`. */
export function play(seed: number, jumps: number, name: string, strategy: Strategy): Report {
  const controller = createGameController({ seed, speedMultiplier: 1000 });
  const state = controller.state;
  const galaxy = state.galaxy;
  const random = createRandom(seed);
  const income: Income = {
    trade: 0,
    contracts: 0,
    dividends: 0,
    caches: 0,
    fights: 0,
    tolls: 0,
    repairs: 0,
    spent: 0
  };
  const report: Report = {
    strategy: name,
    seed,
    checkpoints: [],
    battles: {},
    forced: {},
    stopped: null
  };
  const ship = () => state.ship;
  const credits = () => state.ship.credits;
  const distanceTo = (a: StarSystem, b: StarSystem) =>
    Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y);

  if (strategy.startTier) {
    // A ship placed in space of that tier, with a drive to roam it.
    const tier = strategy.startTier;
    const start = systemsNear(galaxy, { x: 0, y: 0 }, 200 * (tier + 1))
      .filter((s) => s.tier === tier && s.planets.length > 0)
      .sort((a, b) => a.id.localeCompare(b.id))[0];
    if (!start) throw new Error(`No tier ${tier} system near the start`);
    state.systemId = start.id;
    state.mode = { kind: 'orbiting', planetId: start.planets.at(-1)!.id, phase: 0 };
    state.stocks = {};
    state.caches = [];
    state.ship = {
      ...state.ship,
      fitted: { ...state.ship.fitted, engine: { type: 'drive', grade: tier } }
    };
  }

  /** Runs the clock until an in-system flight lands. */
  const flyTo = (planetId: string) => {
    if (state.mode.kind === 'orbiting' && state.mode.planetId === planetId) return;
    const before = credits();
    controller.flyToPlanet(planetId);
    for (let i = 0; i < 200 && state.mode.kind === 'flying'; i++) controller.tick(0.05);
    // Caches are collected on arrival.
    if (strategy.scavenge) income.caches += credits() - before;
  };

  /** Spends with the controller and books what it cost. */
  const spend = (act: () => void) => {
    const before = credits();
    act();
    income.spent += before - credits();
  };

  /** Settles whatever met the ship on arrival: pays or fights, then plays out any battle. */
  const settleEncounters = () => {
    for (let k = 0; k < 5 && (state.encounter || state.battle); k++) {
      if (state.encounter) {
        const { kind } = state.encounter;
        const foe = encounterFoe(state);
        const verdict = foe ? matchup(ship(), foe).verdict : 'deadly';
        const brave = !!strategy.fight && (verdict === 'favourable' || verdict === 'even');
        const before = credits();
        if (kind === 'pirates' || kind === 'patrol')
          controller.resolveEncounter(brave && kind === 'pirates' ? 'refuse' : 'accept');
        else if (kind === 'wanted' || kind === 'skirmish')
          controller.resolveEncounter(brave ? 'accept' : 'refuse');
        else controller.resolveEncounter('accept');
        if (!state.battle && (kind === 'pirates' || kind === 'patrol'))
          income.tolls += Math.max(0, before - credits());
        if (state.encounter && !state.battle) {
          report.forced[kind] = (report.forced[kind] ?? 0) + 1;
          controller.resolveEncounter('refuse');
        }
      }
      if (state.battle) {
        const before = credits();
        for (let round = 0; round < 80 && state.battle && !state.battle.outcome; round++) {
          const at = state.battle.round;
          controller.battleAction('fire');
          // Jammed guns refuse to fire: brace instead.
          if (state.battle && !state.battle.outcome && state.battle.round === at)
            controller.battleAction('brace');
        }
        const outcome = state.battle?.outcome ?? 'unfinished';
        report.battles[outcome] = (report.battles[outcome] ?? 0) + 1;
        income.fights += credits() - before;
        controller.closeBattle();
      }
    }
  };

  /** What the first settlement of `system` pays for `resource`. */
  const saleValue = (system: StarSystem, resource: ResourceId): number => {
    for (const body of systemBodies(system)) {
      const market = marketAt(body);
      if (market?.kind === 'settlement')
        return marketPrice(market, system.economy, resource).sell ?? 0;
    }
    return 0;
  };

  /** Everything the bot does while docked at a settlement. */
  const atSettlement = () => {
    const docked = dockedAt(state);
    if (docked?.market.kind !== 'settlement') return;
    const { planet } = docked;
    const civ = docked.market.civilization;
    const economy = currentSystem(state).economy;
    for (const contract of [...state.contracts]) {
      const before = credits();
      controller.deliverContract(contract.id);
      income.contracts += credits() - before;
    }
    for (const [id, held] of Object.entries(ship().cargo)) {
      const resource = id as ResourceId;
      const reserved = state.contracts
        .filter((c) => c.resource === resource)
        .reduce((sum, c) => sum + c.qty, 0);
      const qty = (held ?? 0) - reserved;
      const price = marketPrice(docked.market, economy, resource).sell ?? 0;
      if (qty <= 0 || price <= (ship().paid[resource] ?? 0)) continue;
      const before = credits();
      if (strategy.splitSales) for (let i = 0; i < qty; i++) controller.sell(resource, 1);
      else controller.sell(resource, qty);
      income.trade += credits() - before;
    }
    if (civ.hasShipyard && ship().hull < shipStats(ship()).maxHull * 0.8) {
      const before = credits();
      controller.repair();
      income.repairs += before - credits();
    }
    const offers = modulesForSale(state, planet.id, civ);
    const cores = ['engine', 'cargo', 'containment', 'armour', 'sensors'] as const;
    offers.forEach((offer, index) => {
      const slot = cores.find((c) => c === MODULES[offer.module.type].slot);
      if (slot && offer.module.grade > coreGrade(ship(), slot) && offer.price < credits() * 0.7)
        spend(() => controller.buyModule(index, true));
    });
    if (strategy.fight) {
      offers.forEach((offer, index) => {
        const kind = MODULES[offer.module.type].slot;
        if (kind !== 'weapon' && kind !== 'shield') return;
        const slot = kind === 'weapon' ? 'weapon1' : 'shield1';
        if (kind === 'shield' && !(slot in ship().fitted)) return;
        const current = ship().fitted[slot]?.grade ?? 0;
        if (offer.module.grade > current && offer.price < credits() * 0.5)
          spend(() => controller.buyModule(index, true));
      });
      for (const bounty of [...(state.bountyOffers[planet.id] ?? [])])
        controller.acceptBounty(bounty.id);
    }
    if (strategy.contracts)
      for (const offer of [...(state.offers[planet.id] ?? [])])
        if (RESOURCES[offer.resource].tier <= shipStats(ship()).maxGasTier)
          controller.acceptContract(offer.id);
    const faction = localFaction(state);
    if (
      strategy.stakes &&
      civ.produces &&
      faction &&
      standingFor(reputationWith(state.reputation, faction.id)).id === 'allied'
    ) {
      for (let i = 0; i < MAX_STAKE; i++) {
        const level = state.holdings.find((h) => h.planetId === planet.id)?.level ?? 0;
        if (level >= MAX_STAKE || stakeCost(civ.techLevel, level) > credits() * 0.6) break;
        spend(() => controller.invest());
      }
    }
  };

  /** Fills the hold with the richest gas it can carry here, contract gas first. */
  const buyGas = () => {
    const system = currentSystem(state);
    const maxTier = shipStats(ship()).maxGasTier;
    let best: { planetId: string; price: number; resource: ResourceId } | null = null;
    for (const body of systemBodies(system)) {
      const market = marketAt(body);
      const stock = state.stocks[body.id];
      if (!market || !stock) continue;
      for (const [id, units] of Object.entries(stock)) {
        const resource = id as ResourceId;
        const { tier } = RESOURCES[resource];
        if (!units || tier > maxTier) continue;
        const price = marketPrice(market, system.economy, resource).buy;
        const bestTier = best ? RESOURCES[best.resource].tier : 0;
        if (tier > bestTier || (tier === bestTier && best && price < best.price))
          best = { planetId: body.id, price, resource };
      }
    }
    if (!best) return;
    flyTo(best.planetId);
    controller.dock();
    const docked = dockedAt(state);
    if (!docked) return;
    const before = credits();
    for (const contract of state.contracts) {
      const need = contract.qty - (ship().cargo[contract.resource] ?? 0);
      const stock = docked.stock[contract.resource];
      if (need > 0 && stock > 0)
        controller.buy(contract.resource, Math.min(need, stock, freeCargo(ship())));
    }
    const stock = dockedAt(state)?.stock[best.resource] ?? 0;
    const qty = Math.min(stock, freeCargo(ship()), Math.floor((credits() * 0.9) / best.price));
    if (qty > 0) controller.buy(best.resource, qty);
    income.trade -= before - credits();
    controller.undock();
  };

  const tendOutposts = () => {
    const system = currentSystem(state);
    for (const outpost of state.outposts.filter((o) => o.systemId === system.id)) {
      flyTo(outpost.planetId);
      controller.collectOutpost();
      for (let level = outpost.level; level < MAX_OUTPOST_LEVEL; level++) {
        const current = state.outposts.find((o) => o.planetId === outpost.planetId)!;
        if (outpostCost(current.systemTier, current.level) > credits() * 0.5) break;
        spend(() => controller.upgradeOutpost());
      }
    }
    const site = systemBodies(system).find((b) => !siteProblem(system, b, state.outposts));
    if (site && outpostCost(system.tier, 0) <= credits() * 0.4) {
      flyTo(site.id);
      spend(() => controller.buildOutpost());
    }
  };

  /** The nearest system with a shipyard selling a better tank, hold or drive it can afford. */
  const findShipyard = (): string | null => {
    const here = currentSystem(state);
    const wants = [
      ['tank', 'containment'],
      ['hold', 'cargo'],
      ['drive', 'engine']
    ] as const;
    let best: { id: string; distance: number } | null = null;
    for (const system of systemsNear(galaxy, here.position, 250)) {
      if (system.tier > coreGrade(ship(), 'engine')) continue;
      for (const body of systemBodies(system)) {
        const civ = body.civilization;
        if (!civ?.hasShipyard) continue;
        const doctrine = doctrineOf(factionOf(galaxy, system));
        const offers = catalogue(galaxy.seed, body.id, civ.techLevel, doctrine, state.jumps);
        const useful = wants.some(([type, slot]) => {
          const offer = offers.find((o) => o.module.type === type);
          return (
            offer && offer.module.grade > coreGrade(ship(), slot) && offer.price < credits() * 0.7
          );
        });
        const distance = distanceTo(here, system);
        if (useful && (!best || distance < best.distance)) best = { id: system.id, distance };
      }
    }
    return best?.id ?? null;
  };

  /** The first hop toward `targetId`, or null when there is no route. */
  const hopToward = (targetId: string): string | null => {
    const route = planRoute(
      galaxy,
      currentSystem(state),
      findSystem(galaxy, targetId),
      shipStats(ship()).jumpRange
    );
    return route && route.length > 1 ? route[1]!.id : null;
  };

  let shipyardTarget: string | null = null;
  let frontierTarget: string | null = null;

  /** Where to jump next: a contract, a shipyard, richer space, or the best market for the hold. */
  const chooseNext = (): string | null => {
    const here = currentSystem(state);
    if (strategy.shop && state.contracts.length === 0) {
      if (shipyardTarget === here.id) shipyardTarget = null;
      if (!shipyardTarget && state.jumps % 5 === 0) shipyardTarget = findShipyard();
      const hop = shipyardTarget && hopToward(shipyardTarget);
      if (hop) return hop;
      shipyardTarget = null;
    }
    const due = [...state.contracts].sort((a, b) => a.deadline - b.deadline)[0];
    const contractHop = due && hopToward(due.toSystemId);
    if (contractHop) return contractHop;
    // With a better drive and some money, head for the richer space it opens.
    const engine = coreGrade(ship(), 'engine');
    if (here.tier < engine && credits() > 3000) {
      if (!frontierTarget || findSystem(galaxy, frontierTarget).tier !== engine)
        frontierTarget =
          systemsNear(galaxy, here.position, 500)
            .filter(
              (s) => s.tier === engine && systemBodies(s).some((b) => b.civilization?.hasShipyard)
            )
            .sort((a, b) => distanceTo(here, a) - distanceTo(here, b))[0]?.id ?? null;
      const hop = frontierTarget && hopToward(frontierTarget);
      if (hop) return hop;
    }
    let best: StarSystem | null = null;
    let bestScore = -1;
    for (const system of systemsNear(galaxy, here.position, shipStats(ship()).jumpRange)) {
      if (system.id === here.id || system.tier > engine) continue;
      const inhabited = systemBodies(system).some((b) => b.civilization);
      let score = 0;
      if (inhabited)
        for (const [id, qty] of Object.entries(ship().cargo))
          score += saleValue(system, id as ResourceId) * (qty ?? 0);
      else if (strategy.outposts && !state.visited.has(system.id)) score = 1;
      // Lean toward richer and unvisited space; a little noise breaks ties.
      const pull = system.tier * 400 * (credits() > 3000 ? 1 : 0.1);
      score += (pull + (state.visited.has(system.id) ? 0 : 20)) * (inhabited ? 1 : 0.1);
      score += random.next();
      if (score > bestScore) {
        bestScore = score;
        best = system;
      }
    }
    return best?.id ?? null;
  };

  /** Where a scavenger jumps next: empty systems with many bodies, a market when holding gas. */
  const chooseScavengerNext = (): string | null => {
    const here = currentSystem(state);
    const holding = Object.keys(ship().cargo).length > 0;
    const score = (s: StarSystem) => {
      const inhabited = systemBodies(s).some((b) => b.civilization);
      return (
        (inhabited ? (holding ? 50 : 0) : 10) +
        systemBodies(s).length +
        s.tier * 100 +
        random.next()
      );
    };
    return (
      systemsNear(galaxy, here.position, shipStats(ship()).jumpRange)
        .filter((s) => s.id !== here.id && s.tier <= coreGrade(ship(), 'engine'))
        .sort((a, b) => score(b) - score(a))[0]?.id ?? null
    );
  };

  const visitSettlements = (onlyWithCargo: boolean) => {
    for (const body of systemBodies(currentSystem(state))) {
      if (!body.civilization) continue;
      if (onlyWithCargo && Object.keys(ship().cargo).length === 0) continue;
      flyTo(body.id);
      controller.dock();
      atSettlement();
      controller.undock();
    }
  };

  const checkpoint = () => {
    const stats = shipStats(ship());
    report.checkpoints.push({
      jumps: state.jumps,
      credits: credits(),
      gasTier: stats.maxGasTier,
      engine: coreGrade(ship(), 'engine'),
      cargo: stats.cargoCapacity,
      armour: coreGrade(ship(), 'armour'),
      systemTier: currentSystem(state).tier,
      dividendPerJump: totalDividends(state.holdings, state.reputation),
      stakes: state.holdings.length,
      outposts: state.outposts.map((o) => o.level),
      alliedFactions: Object.values(state.reputation).filter((r) => standingFor(r).id === 'allied')
        .length,
      income: { ...income }
    });
  };

  try {
    while (state.jumps < jumps) {
      settleEncounters();
      let next: string | null;
      if (strategy.scavenge) {
        for (const cache of [...state.caches]) flyTo(cache.planetId);
        visitSettlements(true);
        next = chooseScavengerNext();
      } else {
        if (strategy.outposts) tendOutposts();
        visitSettlements(false);
        buyGas();
        next = chooseNext();
      }
      if (!next) {
        report.stopped = `no system to jump to at jump ${state.jumps}`;
        break;
      }
      const before = state.jumps;
      controller.showGalaxy();
      controller.jumpTo(next);
      controller.tick(JUMP_SECONDS + 0.1);
      controller.showSystem();
      if (state.jumps === before) {
        report.stopped = `jump refused at jump ${state.jumps}`;
        break;
      }
      income.dividends += totalDividends(state.holdings, state.reputation);
      if (CHECKPOINTS.includes(state.jumps)) checkpoint();
    }
  } catch (error) {
    report.stopped = (error as Error).stack ?? String(error);
  }
  if (report.checkpoints.at(-1)?.jumps !== state.jumps) checkpoint();
  return report;
}

/** One report as readable lines: a header, then one line per checkpoint. */
export function formatReport(report: Report): string {
  const lines = [
    `== ${report.strategy} seed ${report.seed}` +
      `  battles ${JSON.stringify(report.battles)}` +
      `  forced ${JSON.stringify(report.forced)}` +
      (report.stopped ? `  STOPPED: ${report.stopped}` : '')
  ];
  for (const c of report.checkpoints) {
    const i = c.income;
    lines.push(
      `  j${c.jumps} cr=${c.credits} gas=T${c.gasTier} engine=${c.engine} armour=${c.armour}` +
        ` cargo=${c.cargo} space=T${c.systemTier} allied=${c.alliedFactions}` +
        (c.stakes ? ` stakes=${c.stakes} div/j=${c.dividendPerJump}` : '') +
        (c.outposts.length ? ` outposts=${c.outposts.join(',')}` : '') +
        ` | trade=${i.trade} contracts=${i.contracts} dividends=${i.dividends}` +
        ` caches=${i.caches} fights=${i.fights} tolls=-${i.tolls} repairs=-${i.repairs}` +
        ` spent=-${i.spent}`
    );
  }
  return lines.join('\n');
}

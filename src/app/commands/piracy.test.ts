import { describe, expect, it } from 'vitest';
import { createGameController } from '../gameController';
import { RAID_PENALTY, RAIDED_STANDING } from '../../domain/politics/reputation';
import type { Vessel } from '../../domain/travel/traffic';
import { JUMP_SECONDS } from '../../domain/travel/navigation';
import { runFor } from './testing';
import { systemsNear } from '../../domain/world/galaxy';
import { systemBodies } from '../../domain/world/system';
import { findFaction, isIndependent, neighbours } from '../../domain/politics/factions';
import { MARQUE_JUMPS } from '../../domain/politics/marque';
import { restockSystem } from '../../domain/trade/market';

/** Raiding the merchant ships that cross a system. Seed 1 starts in the home power's space. */
const start = () => {
  const controller = createGameController({ seed: 1 });
  return { controller, traffic: controller.state.traffic };
};

/** Plays the battle under way to its end, firing (or bracing while jammed). */
const fightOut = (controller: ReturnType<typeof createGameController>) => {
  for (let round = 0; round < 60 && !controller.state.battle?.outcome; round++) {
    const battle = controller.state.battle!;
    controller.battleAction(battle.you.jammed ? 'brace' : 'fire');
  }
};

describe('merchant traffic in play', () => {
  it("crosses the start system, flown by its power's merchants", () => {
    const { traffic } = start();
    expect(traffic.length).toBeGreaterThan(0);
    for (const v of traffic) expect(v.factionId).toBe('r0_0');
  });

  it('is rolled again on every arrival', () => {
    const { controller, traffic } = start();
    controller.showGalaxy();
    const option = controller.getSnapshot().jumps.find((j) => j.inRange)!;
    controller.jumpTo(option.system.id);
    runFor(controller, JUMP_SECONDS + 0.1);
    expect(controller.state.traffic.map((v) => v.id)).not.toEqual(traffic.map((v) => v.id));
    for (const v of controller.state.traffic) expect(v.id.startsWith(option.system.id)).toBe(true);
  });
});

describe('hailing a merchant', () => {
  it('shows it and the ship a fight would bring, and lets it pass quietly', () => {
    const { controller, traffic } = start();
    const vessel = traffic[0]!;
    controller.hailVessel(vessel.id);
    const snapshot = controller.getSnapshot();
    expect(snapshot.encounter).toEqual({ kind: 'vessel', vessel });
    expect(snapshot.encounterFoe).toMatchObject({ kind: 'merchant', name: vessel.name });
    const fx = controller.state.fx.length;
    controller.resolveEncounter('refuse');
    expect(controller.state.encounter).toBeNull();
    expect(controller.state.fx.length).toBe(fx);
    expect(controller.state.traffic).toContain(vessel);
    expect(controller.state.reputation.r0_0).toBe(10);
  });

  it('is ignored while docked or flying', () => {
    const { controller, traffic } = start();
    controller.dock();
    controller.hailVessel(traffic[0]!.id);
    expect(controller.state.encounter).toBeNull();
    controller.undock();
    const other = controller
      .getSnapshot()
      .planets.find((p) => p.id !== controller.getSnapshot().orbiting?.id)!;
    controller.flyToPlanet(other.id);
    controller.hailVessel(traffic[0]!.id);
    expect(controller.state.encounter).toBeNull();
  });
});

describe('attacking a merchant', () => {
  const attack = (controller: ReturnType<typeof createGameController>, vessel: Vessel) => {
    controller.hailVessel(vessel.id);
    controller.resolveEncounter('accept');
  };

  it('turns its power hostile at once and starts a fight against it', () => {
    const { controller, traffic } = start();
    const vessel = traffic[0]!;
    attack(controller, vessel);
    const { state } = controller;
    expect(state.reputation.r0_0).toBe(RAIDED_STANDING);
    expect(state.battle).toMatchObject({
      factionId: 'r0_0',
      bounty: vessel.purse,
      foe: { kind: 'merchant', name: vessel.name }
    });
    expect(state.traffic.find((v) => v.id === vessel.id)).toBeUndefined();
    expect(state.career.stats.raids).toBe(1);
    expect(state.achievements.has('raid-1')).toBe(true);
  });

  it('costs more standing with every further attack', () => {
    const { controller } = start();
    controller.state.traffic = [
      ...controller.state.traffic,
      ...controller.state.traffic.map((v) => ({ ...v, id: `${v.id}b` }))
    ];
    attack(controller, controller.state.traffic[0]!);
    controller.state.battle = null;
    attack(controller, controller.state.traffic[0]!);
    expect(controller.state.reputation.r0_0).toBe(RAIDED_STANDING - RAID_PENALTY);
  });

  it('pays the purse when won, and adds it to the plunder', () => {
    const { controller, traffic } = start();
    // A ship that cannot miss and cannot lose, to see the payout.
    controller.state.ship = { ...controller.state.ship, hull: 100_000 };
    const vessel = traffic[0]!;
    attack(controller, vessel);
    const credits = controller.state.ship.credits;
    fightOut(controller);
    const battle = controller.state.battle!;
    expect(['won', 'routed', 'fled']).toContain(battle.outcome);
    if (battle.outcome === 'won') {
      expect(controller.state.ship.credits).toBe(credits + vessel.purse);
      expect(controller.state.career.stats.plunder).toBe(vessel.purse);
    }
    // The power turned hostile when the raid began, and the win changes nothing more.
    expect(controller.state.reputation.r0_0).toBe(RAIDED_STANDING);
  });
});

describe('reprisals in play', () => {
  const hunted = (escape: number) => {
    const controller = createGameController({ seed: 1 });
    controller.state.reputation = { r0_0: -80 };
    controller.state.encounter = {
      kind: 'reprisal',
      factionId: 'r0_0',
      factionName: 'Home',
      bounty: 300,
      escape
    };
    controller.dismissMessage();
    return controller;
  };

  it('bring heavier warships than a patrol, which never run', () => {
    const controller = hunted(0.5);
    const foe = controller.getSnapshot().encounterFoe!;
    expect(foe).toMatchObject({ kind: 'patrol', name: 'Home hunters', fearless: true });
    controller.resolveEncounter('accept');
    expect(controller.state.battle).toMatchObject({ bounty: 300, factionId: 'r0_0' });
  });

  it('can be outrun, or corner a ship whose run fails', () => {
    const away = hunted(1);
    away.resolveEncounter('refuse');
    expect(away.state.encounter).toBeNull();
    expect(away.state.battle).toBeNull();
    expect(away.state.fx.at(-1)).toMatchObject({ kind: 'notice', title: 'Outran them' });
    const cornered = hunted(0);
    cornered.resolveEncounter('refuse');
    expect(cornered.state.encounter).toBeNull();
    expect(cornered.state.battle?.foe.name).toBe('Home hunters');
  });

  it('meet the ship on most arrivals in the space of a power out for blood', () => {
    let reprisals = 0;
    let arrivals = 0;
    for (let jumps = 10; jumps < 22; jumps++) {
      const controller = createGameController({ seed: 1 });
      controller.state.jumps = jumps;
      controller.showGalaxy();
      const option = controller.getSnapshot().jumps.find((j) => j.inRange)!;
      controller.state.reputation = { r0_0: -80 };
      controller.jumpTo(option.system.id);
      runFor(controller, JUMP_SECONDS + 0.1);
      if (controller.getSnapshot().faction?.id !== 'r0_0') continue;
      arrivals++;
      if (controller.state.encounter?.kind === 'reprisal') reprisals++;
    }
    expect(arrivals).toBeGreaterThan(5);
    expect(reprisals / arrivals).toBeGreaterThan(0.5);
  });
});

describe('amnesty for a pirate', () => {
  it('costs more the deeper the grudge', () => {
    const fee = (reputation: number) => {
      const controller = createGameController({ seed: 1 });
      controller.state.reputation = { r0_0: reputation };
      controller.dismissMessage();
      return controller.getSnapshot().faction?.amnesty ?? 0;
    };
    expect(fee(-40)).toBeGreaterThan(fee(-31));
    expect(fee(-90)).toBeGreaterThan(fee(-40) * 2);
  });
});

describe('the response to a raid', () => {
  /** Raids a copy of the start system's first merchant, renamed `id`, and ends the fight. */
  const raidAndClose = (id: string, outcome: 'won' | 'fled' | 'lost') => {
    const controller = createGameController({ seed: 1 });
    const vessel = { ...controller.state.traffic[0]!, id };
    controller.state.traffic = [vessel];
    controller.hailVessel(id);
    controller.resolveEncounter('accept');
    controller.state.battle = { ...controller.state.battle!, outcome };
    controller.closeBattle();
    return controller.state;
  };

  it("brings the power's hunters to a settled system about half the time, once the fight is over", () => {
    const met = Array.from({ length: 60 }, (_, i) => raidAndClose(`v${i}`, 'won').encounter);
    const hunters = met.filter((e) => e !== null);
    for (const e of hunters) expect(e).toMatchObject({ kind: 'reprisal', factionId: 'r0_0' });
    expect(hunters.length / met.length).toBeGreaterThan(0.3);
    expect(hunters.length / met.length).toBeLessThan(0.7);
  });

  it('comes even after the merchant got away, but not for a ship towed off', () => {
    const drawn = Array.from({ length: 60 }, (_, i) => `v${i}`).find(
      (id) => raidAndClose(id, 'won').encounter !== null
    )!;
    expect(raidAndClose(drawn, 'fled').encounter?.kind).toBe('reprisal');
    expect(raidAndClose(drawn, 'lost').encounter).toBeNull();
  });
});

describe('extorting a merchant', () => {
  const demand = (id: string, hull: number) => {
    const controller = createGameController({ seed: 1 });
    const vessel = { ...controller.state.traffic[0]!, id };
    controller.state.traffic = [vessel];
    controller.state.ship = { ...controller.state.ship, hull };
    controller.hailVessel(id);
    const credits = controller.state.ship.credits;
    controller.extortVessel();
    return { state: controller.state, vessel, gained: controller.state.ship.credits - credits };
  };

  it('pays part of the purse to a captain it dares not fight, and is a raid all the same', () => {
    const paid = Array.from({ length: 30 }, (_, i) => demand(`v${i}`, 100_000)).filter(
      (r) => r.state.battle === null
    );
    expect(paid.length).toBeGreaterThan(15);
    for (const { state, vessel, gained } of paid) {
      expect(gained).toBe(Math.round(vessel.purse * 0.6));
      expect(state.reputation.r0_0).toBe(RAIDED_STANDING);
      expect(state.career.stats.raids).toBe(1);
      expect(state.career.stats.plunder).toBe(gained);
      expect(state.traffic).toEqual([]);
      // Its power's warships may still come, at once.
      if (state.encounter) expect(state.encounter.kind).toBe('reprisal');
    }
  });

  it('fights back against a captain it could beat', () => {
    const { state, gained } = demand('v0', 1);
    expect(gained).toBe(0);
    expect(state.battle?.foe.kind).toBe('merchant');
    expect(state.reputation.r0_0).toBe(RAIDED_STANDING);
  });
});

describe('infamy in play', () => {
  it('grows with every raid, whoever flew the ship, and fades on arrival', () => {
    const { controller, traffic } = start();
    controller.state.traffic = traffic.map((v) => ({ ...v, factionId: null, factionName: null }));
    controller.hailVessel(controller.state.traffic[0]!.id);
    controller.resolveEncounter('accept');
    expect(controller.state.infamy).toBe(1);
    // An independent trader's raid angers no power.
    expect(controller.state.reputation.r0_0).toBe(10);
    controller.state.battle = null;
    controller.showGalaxy();
    const option = controller.getSnapshot().jumps.find((j) => j.inRange)!;
    controller.jumpTo(option.system.id);
    runFor(controller, JUMP_SECONDS + 0.1);
    expect(controller.state.infamy).toBe(0.95);
  });

  it('sends a bounty hunter who fights to the end, or can be outrun', () => {
    const controller = createGameController({ seed: 1 });
    controller.state.encounter = { kind: 'hunter', name: 'Mara Quill', bounty: 250, escape: 0 };
    controller.dismissMessage();
    expect(controller.getSnapshot().encounterFoe).toMatchObject({
      kind: 'hunter',
      name: 'Mara Quill',
      fearless: true
    });
    controller.resolveEncounter('refuse');
    expect(controller.state.battle).toMatchObject({ bounty: 250, factionId: null });
  });
});

describe('escorted merchants in play', () => {
  it('cross the systems of a power that hates the captain, and fight to the end', () => {
    const escorted: Vessel[] = [];
    for (let jumps = 10; jumps < 20 && escorted.length === 0; jumps++) {
      const controller = createGameController({ seed: 1 });
      controller.state.jumps = jumps;
      controller.state.reputation = { r0_0: -80 };
      controller.showGalaxy();
      const option = controller.getSnapshot().jumps.find((j) => j.inRange)!;
      controller.jumpTo(option.system.id);
      runFor(controller, JUMP_SECONDS + 0.1);
      controller.state.encounter = null;
      const vessel = controller.state.traffic.find((v) => v.escorted);
      if (!vessel) continue;
      escorted.push(vessel);
      controller.hailVessel(vessel.id);
      expect(controller.getSnapshot().encounterFoe).toMatchObject({ fearless: true });
    }
    expect(escorted.length).toBe(1);
  });
});

describe('a fixer at an independent world', () => {
  /** A seed-1 controller moved to orbit the nearest independent settlement, then docked. */
  const dockedIndependent = () => {
    const controller = createGameController({ seed: 1 });
    const { state } = controller;
    const system = systemsNear(state.galaxy, { x: 0, y: 0 }, 300)
      .filter((s) => isIndependent(state.galaxy, s))
      .sort(
        (a, b) => Math.hypot(a.position.x, a.position.y) - Math.hypot(b.position.x, b.position.y)
      )[0]!;
    const planet = systemBodies(system).find((p) => p.civilization)!;
    state.systemId = system.id;
    state.stocks = restockSystem(system, 1, state.jumps);
    state.mode = { kind: 'orbiting', planetId: planet.id, phase: 0 };
    controller.dock();
    expect(controller.getSnapshot().docked).toBe(true);
    return controller;
  };

  it('wipes the infamy for a fee, and is found nowhere else', () => {
    const controller = dockedIndependent();
    controller.state.infamy = 4;
    controller.state.ship = { ...controller.state.ship, credits: 100_000 };
    controller.dismissMessage();
    const fixer = controller.getSnapshot().fixer!;
    expect(fixer.infamy).toBe(4);
    controller.lieLow();
    expect(controller.state.infamy).toBe(0);
    expect(controller.state.ship.credits).toBe(100_000 - fixer.fee);
    expect(controller.getSnapshot().fixer).toBeNull();
    const home = createGameController({ seed: 1 });
    home.state.infamy = 4;
    home.dock();
    expect(home.getSnapshot().fixer).toBeNull();
  });
});

describe('letters of marque', () => {
  /** The first seed whose home power is at war: the captain docked at home, and the enemy. */
  const commissioned = () => {
    for (let seed = 1; seed < 60; seed++) {
      const controller = createGameController({ seed });
      const home = findFaction(controller.state.galaxy, 'r0_0');
      const enemy = neighbours(controller.state.galaxy, home).find((n) => n.relation === 'war');
      if (!enemy || controller.state.traffic.length === 0) continue;
      controller.state.ship = { ...controller.state.ship, credits: 100_000, hull: 100_000 };
      controller.dock();
      return { controller, enemy: enemy.faction };
    }
    throw new Error('No home power at war');
  };

  it("are sold at an embassy against the power's enemies, and renewed rather than doubled", () => {
    const { controller, enemy } = commissioned();
    const row = controller.getSnapshot().embassy!.relations.find((r) => r.id === enemy.id)!;
    expect(row.marque).toMatchObject({ jumpsLeft: null });
    controller.buyMarque(enemy.id);
    expect(controller.state.ship.credits).toBe(100_000 - row.marque!.cost);
    expect(controller.state.marques).toEqual([
      expect.objectContaining({ issuerId: 'r0_0', targetId: enemy.id, expires: MARQUE_JUMPS })
    ]);
    controller.buyMarque(enemy.id);
    expect(controller.state.marques).toHaveLength(1);
    const pact = controller.getSnapshot().embassy!.relations.find((r) => r.relation === 'pact');
    if (pact) {
      controller.buyMarque(pact.id);
      expect(controller.state.marques).toHaveLength(1);
    }
  });

  it("make a raid on the enemy's shipping a privateer's: no infamy, a prize, the issuer's favour", () => {
    const { controller, enemy } = commissioned();
    controller.buyMarque(enemy.id);
    controller.undock();
    const before = controller.state.reputation.r0_0!;
    // Extort until a merchant of the enemy pays: then the prize comes on top of its share.
    for (let i = 0; i < 20; i++) {
      const vessel = {
        ...controller.state.traffic[0]!,
        id: `e${i}`,
        factionId: enemy.id,
        factionName: enemy.name
      };
      controller.state.traffic = [vessel];
      controller.state.encounter = null;
      controller.state.battle = null;
      controller.hailVessel(vessel.id);
      const credits = controller.state.ship.credits;
      controller.extortVessel();
      if (controller.state.battle) continue;
      const taken = Math.round(vessel.purse * 0.6);
      expect(controller.state.ship.credits - credits).toBe(taken + Math.ceil(taken * 0.5));
      break;
    }
    expect(controller.state.infamy).toBe(0);
    expect(controller.state.achievements.has('privateer')).toBe(true);
    expect(controller.state.reputation.r0_0).toBeGreaterThan(before + 4);
    expect(controller.state.reputation[enemy.id]).toBeLessThanOrEqual(RAIDED_STANDING);
  });

  it('lapse after their jumps', () => {
    const { controller, enemy } = commissioned();
    controller.buyMarque(enemy.id);
    controller.undock();
    controller.state.jumps = MARQUE_JUMPS;
    controller.showGalaxy();
    const option = controller.getSnapshot().jumps.find((j) => j.inRange)!;
    controller.jumpTo(option.system.id);
    runFor(controller, JUMP_SECONDS + 0.1);
    expect(controller.state.marques).toEqual([]);
  });
});

describe('a pirate career', () => {
  it('earns its medals: the first raid, a purse taken by threat alone', () => {
    const controller = createGameController({ seed: 1 });
    controller.state.ship = { ...controller.state.ship, hull: 100_000 };
    for (let i = 0; i < 20 && !controller.state.achievements.has('extortion'); i++) {
      const vessel = { ...controller.state.traffic[0]!, id: `x${i}` };
      controller.state.traffic = [vessel];
      controller.state.encounter = null;
      controller.state.battle = null;
      controller.hailVessel(vessel.id);
      controller.extortVessel();
    }
    expect(controller.state.achievements.has('raid-1')).toBe(true);
    expect(controller.state.achievements.has('extortion')).toBe(true);
    expect(controller.state.achievements.has('privateer')).toBe(false);
  });
});

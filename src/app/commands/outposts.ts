import { spaceOf } from '../../domain/politics/territory';
import {
  buildOutpost,
  collectOutpost,
  upgradeOutpost,
  type Outpost
} from '../../domain/trade/outposts';
import { currentSystem, orbitingPlanet } from '../state';
import type { CommandContext } from './context';

/** The captain's own refinery outposts: building, upgrading and collecting. */
export function outpostCommands(ctx: CommandContext) {
  const { state } = ctx;

  /** The captain's outpost on the planet the ship orbits, if any. */
  function outpostHere(): Outpost | null {
    const planet = orbitingPlanet(state);
    if (!planet || state.jump) return null;
    return state.outposts.find((o) => o.planetId === planet.id) ?? null;
  }

  function replaceOutpost(outpost: Outpost) {
    state.outposts = state.outposts.map((o) => (o.planetId === outpost.planetId ? outpost : o));
  }

  return {
    /** Builds a refinery outpost on the planet the ship orbits. */
    buildOutpost() {
      const planet = orbitingPlanet(state);
      if (!planet || ctx.busy()) return;
      const system = currentSystem(state);
      const untapped = spaceOf(ctx.galaxy, system).kind === 'void';
      const result = buildOutpost(
        state.ship,
        system,
        planet,
        state.outposts,
        state.jumps,
        untapped
      );
      if (!result.ok) return ctx.say(result.reason);
      state.ship = result.ship;
      state.outposts = [...state.outposts, result.outpost];
      ctx.fx({ kind: 'outpost', change: 'built', outpost: result.outpost, qty: 0 });
      ctx.checkAchievements();
      ctx.say(null);
    },
    /** Upgrades the outpost on the planet the ship orbits. */
    upgradeOutpost() {
      const outpost = outpostHere();
      if (!outpost) return;
      const result = upgradeOutpost(state.ship, outpost, state.jumps);
      if (!result.ok) return ctx.say(result.reason);
      state.ship = result.ship;
      replaceOutpost(result.outpost);
      ctx.fx({ kind: 'outpost', change: 'upgraded', outpost: result.outpost, qty: 0 });
      ctx.checkAchievements();
      ctx.say(null);
    },
    /** Loads the gas the outpost on the orbited planet has stored. */
    collectOutpost() {
      const outpost = outpostHere();
      if (!outpost) return;
      const result = collectOutpost(state.ship, outpost, state.jumps);
      if (!result.ok) return ctx.say(result.reason);
      state.ship = result.ship;
      replaceOutpost(result.outpost);
      ctx.fx({ kind: 'outpost', change: 'collected', outpost: result.outpost, qty: result.qty });
      ctx.say(null);
    }
  };
}

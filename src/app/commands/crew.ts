import { ROLES } from '../../domain/crew/crew';
import type { CommandContext } from './context';

/** Hiring and dismissing officers. */
export function crewCommands(ctx: CommandContext) {
  const { state } = ctx;

  return {
    /** Signs on a recruit waiting where the ship is docked, for their fee. One officer per role. */
    hire(id: string) {
      const { planet } = ctx.dockedCivilization();
      const waiting = state.recruits[planet.id] ?? [];
      const recruit = waiting.find((r) => r.id === id);
      if (!recruit) return ctx.say('That recruit has moved on.');
      const taken = state.crew.find((m) => m.role === recruit.role);
      if (taken)
        return ctx.say(
          `You already have a ${ROLES[recruit.role].name.toLowerCase()}: ${taken.name}.`
        );
      if (recruit.fee > state.ship.credits) return ctx.say('Not enough credits.');
      const { fee, ...member } = recruit;
      ctx.pay(fee);
      state.crew = [...state.crew, member];
      state.recruits = { ...state.recruits, [planet.id]: waiting.filter((r) => r.id !== id) };
      ctx.fx({ kind: 'crew', change: 'hired', member });
      ctx.checkAchievements();
      ctx.say(null);
    },
    /** Lets a crew member go. */
    dismiss(id: string) {
      if (!state.crew.some((m) => m.id === id)) return;
      state.crew = state.crew.filter((m) => m.id !== id);
      ctx.say(null);
    }
  };
}

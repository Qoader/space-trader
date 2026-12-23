import type { createGameController } from '../gameController';
import { GAS_COLOURS, type ResourceId } from '../../domain/economy/resources';

/** Helpers the command tests share. */

export const runFor = (controller: ReturnType<typeof createGameController>, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 30) controller.tick(1 / 30);
};

/** Tier 1 of the colour the current system produces: every civilization there sells it. */
export const producedGas = (controller: ReturnType<typeof createGameController>): ResourceId => {
  const { economy } = controller.getSnapshot().system;
  return `${GAS_COLOURS.find((c) => economy.demand[c] === 'produces')!}1`;
};

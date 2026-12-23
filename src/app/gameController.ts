import { generateGalaxy } from '../domain/world/galaxy';
import { newGameState, restoredState } from './newGame';
import { saveGame, type SavedGame } from './save';
import { buildSnapshot, type GameSnapshot } from './snapshot';
import { createCommandContext } from './commands/context';
import { travelCommands } from './commands/travel';
import { stationCommands } from './commands/station';
import { tradeCommands } from './commands/trade';
import { shipyardCommands } from './commands/shipyard';
import { crewCommands } from './commands/crew';
import { outpostCommands } from './commands/outposts';
import { combatCommands } from './commands/combat';

export type GameControllerOptions = {
  /** Galaxy of a new game. Ignored when `saved` is given. */
  seed?: number;
  /** Resumes a stored game instead of starting a new one. Throws if it does not fit its galaxy. */
  saved?: SavedGame;
  /** Divides in-system flight times. Tests use it to keep journeys short. */
  speedMultiplier?: number;
};

export type GameController = ReturnType<typeof createGameController>;

/**
 * One game session: owns the mutable state, advances it with `tick`, applies the commands the
 * UI issues (each feature's in `commands/`), and publishes a snapshot whenever something
 * discrete changes.
 */
export function createGameController({
  seed: newSeed = 1,
  saved,
  speedMultiplier = 1
}: GameControllerOptions = {}) {
  const galaxy = generateGalaxy(saved?.seed ?? newSeed);
  const state = saved ? restoredState(galaxy, saved) : newGameState(galaxy);
  const listeners = new Set<(snapshot: GameSnapshot) => void>();
  let version = 0;
  let snapshot = buildSnapshot(state, version);

  function publish() {
    version++;
    snapshot = buildSnapshot(state, version);
    for (const listener of listeners) listener(snapshot);
  }

  const ctx = createCommandContext(state, { speedMultiplier, publish });

  return {
    state,
    getSnapshot: () => snapshot,
    /** The session as it stands, ready to store. */
    save: () => saveGame(state),
    subscribe(listener: (snapshot: GameSnapshot) => void) {
      listeners.add(listener);
      listener(snapshot);
      return () => listeners.delete(listener);
    },
    ...travelCommands(ctx),
    ...stationCommands(ctx),
    ...tradeCommands(ctx),
    ...shipyardCommands(ctx),
    ...crewCommands(ctx),
    ...outpostCommands(ctx),
    ...combatCommands(ctx),
    dismissMessage: () => ctx.say(null)
  };
}

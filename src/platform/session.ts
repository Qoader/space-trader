import { createGameController, type GameController } from '../app/gameController';
import { parseSave } from '../app/save';
import { optionsFromQuery } from './urlOptions';

/** localStorage key of the saved game. */
export const SAVE_KEY = 'space-trader:save';

/** The part of `Storage` a session uses, so tests can pass a plain object. */
export type SaveStore = Pick<Storage, 'getItem' | 'setItem'>;

export type Session = {
  controller: GameController;
  /** False when the URL pins the seed: such games are neither loaded nor saved. */
  persistent: boolean;
};

/** A random galaxy seed in [1, 2^32 − 1], from the browser's crypto source. */
export function randomSeed(): number {
  const [value = 0] = crypto.getRandomValues(new Uint32Array(1));
  return value || 1;
}

/** `localStorage`, or null where the browser refuses it (some private modes). */
export function browserStore(): SaveStore | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * The game to show on page load. `?seed=` pins a fresh galaxy that is never saved (the e2e tests
 * rely on this); otherwise the stored game resumes, or a new random galaxy starts.
 */
export function startSession(
  search: string,
  store: SaveStore | null,
  makeSeed: () => number = randomSeed
): Session {
  const options = optionsFromQuery(search);
  if (options.seed !== undefined) {
    return { controller: createGameController(options), persistent: false };
  }
  const saved = parseSave(readSave(store));
  if (saved) {
    try {
      return { controller: createGameController({ ...options, saved }), persistent: true };
    } catch {
      // The save names systems or planets its galaxy lacks: start over.
    }
  }
  return newSession(search, true, makeSeed);
}

/** A new game in a new random galaxy, keeping the URL's other options. */
export function newSession(
  search: string,
  persistent: boolean,
  makeSeed: () => number = randomSeed
): Session {
  const { speedMultiplier } = optionsFromQuery(search);
  // A galaxy without a single shipyard has no starting planet; another seed will.
  for (let attempt = 1; ; attempt++) {
    try {
      return {
        controller: createGameController({ seed: makeSeed(), speedMultiplier }),
        persistent
      };
    } catch (error) {
      if (attempt >= 20) throw error;
    }
  }
}

/** Stores the session's game, if it is persistent. A full or refused store is not fatal. */
export function storeSession(session: Session, store: SaveStore | null) {
  if (!session.persistent || !store) return;
  try {
    store.setItem(SAVE_KEY, JSON.stringify(session.controller.save()));
  } catch {
    // Quota exceeded or storage disabled: the game goes on unsaved.
  }
}

function readSave(store: SaveStore | null): string | null {
  try {
    return store?.getItem(SAVE_KEY) ?? null;
  } catch {
    return null;
  }
}

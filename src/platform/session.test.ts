import { describe, expect, it } from 'vitest';
import {
  newSession,
  randomSeed,
  SAVE_KEY,
  startSession,
  storeSession,
  type SaveStore
} from './session';

const memoryStore = (initial: Record<string, string> = {}) => {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value)
  } satisfies SaveStore & { items: Map<string, string> };
};

describe('startSession', () => {
  it('pins the URL seed and never saves it', () => {
    const store = memoryStore();
    const session = startSession('?seed=5&speed=3', store, () => 99);
    expect(session.persistent).toBe(false);
    expect(session.controller.getSnapshot().seed).toBe(5);
    storeSession(session, store);
    expect(store.items.size).toBe(0);
  });

  it('starts a new random galaxy when nothing is saved, and saves it', () => {
    const store = memoryStore();
    const session = startSession('', store, () => 42);
    expect(session.persistent).toBe(true);
    expect(session.controller.getSnapshot().seed).toBe(42);
    storeSession(session, store);
    expect(JSON.parse(store.items.get(SAVE_KEY)!)).toMatchObject({ seed: 42 });
  });

  it('resumes the saved game', () => {
    const first = startSession('', memoryStore(), () => 42);
    first.controller.dock();
    first.controller.refuel();
    const store = memoryStore();
    storeSession(first, store);
    const resumed = startSession('', store, () => 7);
    expect(resumed.controller.getSnapshot().seed).toBe(42);
    expect(resumed.controller.getSnapshot().docked).toBe(true);
  });

  it('starts over when the save is corrupt or does not fit its galaxy', () => {
    expect(
      startSession('', memoryStore({ [SAVE_KEY]: '{oops' }), () => 7).controller.getSnapshot().seed
    ).toBe(7);
    const saved = { ...startSession('', memoryStore(), () => 42).controller.save(), systemId: 'x' };
    const store = memoryStore({ [SAVE_KEY]: JSON.stringify(saved) });
    expect(startSession('', store, () => 7).controller.getSnapshot().seed).toBe(7);
  });

  it('survives a store that throws', () => {
    const broken: SaveStore = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      }
    };
    const session = startSession('', broken, () => 3);
    expect(() => storeSession(session, broken)).not.toThrow();
  });
});

describe('newSession', () => {
  it('starts a new galaxy and keeps persistence', () => {
    const seeds = [11, 12];
    const session = newSession('?speed=4', false, () => seeds.shift()!);
    expect(session.persistent).toBe(false);
    expect(session.controller.getSnapshot().seed).toBe(11);
  });
});

describe('randomSeed', () => {
  it('returns a positive 32-bit integer', () => {
    for (let i = 0; i < 20; i++) {
      const seed = randomSeed();
      expect(Number.isInteger(seed)).toBe(true);
      expect(seed).toBeGreaterThan(0);
      expect(seed).toBeLessThanOrEqual(0xffffffff);
    }
  });
});

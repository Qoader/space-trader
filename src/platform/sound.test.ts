import { describe, expect, it } from 'vitest';
import { createSound } from './sound';

const memoryStore = () => {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value)
  };
};

describe('sound', () => {
  it('remembers muting across sessions', () => {
    const store = memoryStore();
    const sound = createSound(store);
    expect(sound.muted).toBe(false);
    sound.setMuted(true);
    expect(createSound(store).muted).toBe(true);
  });

  it('stays silent, without throwing, where WebAudio is missing', () => {
    const sound = createSound(null);
    expect(() => {
      sound.unlock();
      sound.play('coin', 3);
    }).not.toThrow();
  });
});

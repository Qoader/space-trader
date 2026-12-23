import { describe, expect, it } from 'vitest';
import { createGameController } from '../app/gameController';
import { createSoundCues, soundOf } from './soundCues';

describe('sound cues', () => {
  it('give every event a sound, louder for richer sales', () => {
    expect(soundOf({ id: 1, kind: 'sale', resource: 'red1', qty: 1, profit: 100 })).toEqual([
      'coin',
      2
    ]);
    expect(soundOf({ id: 2, kind: 'sale', resource: 'red1', qty: 1, profit: -5 })).toEqual([
      'loss'
    ]);
    expect(soundOf({ id: 3, kind: 'jump' })).toEqual(['jump']);
  });

  it('play only what a snapshot brings new: events once, docking as it happens', () => {
    const controller = createGameController({ seed: 1 });
    const cues = createSoundCues(controller.getSnapshot());
    expect(cues(controller.getSnapshot())).toEqual([]);
    controller.dock();
    expect(cues(controller.getSnapshot())).toEqual([['dock']]);
    expect(cues(controller.getSnapshot())).toEqual([]);
  });
});

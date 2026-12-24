import type { GameSnapshot } from '../app/snapshot';
import type { FxEvent } from '../app/state';
import type { SoundName } from './sound';

/** What a sound cue plays: a sound, and how hard (1 when left out). */
export type Cue = [SoundName, number?];

/** The sound each celebrated event makes. */
export function soundOf(event: FxEvent): Cue | null {
  switch (event.kind) {
    case 'favour':
    case 'wrecked':
      return null;
    case 'sale':
      return event.profit > 0 ? ['coin', event.profit / 50] : ['loss'];
    case 'notice':
      return [event.tone === 'bad' ? 'bad' : 'good'];
    case 'expired':
    case 'seized':
      return ['bad'];
    case 'achievement':
      return ['goal'];
    case 'dividend':
    case 'gift':
      return ['coin', 1];
    case 'stake':
      return ['contract'];
    case 'standing':
      return [event.up ? 'goal' : 'bad'];
    case 'territory':
      return ['herald'];
    case 'contact':
    case 'warp':
      return ['rank'];
    case 'bounty':
      return event.change === 'claimed' ? ['rank'] : ['bad'];
    case 'outpost':
      return [
        ({ built: 'contract', upgraded: 'goal', collected: 'cache', full: 'good' } as const)[
          event.change
        ]
      ];
    case 'crew':
      return [({ promoted: 'goal', hired: 'contract', left: 'bad' } as const)[event.change]];
    case 'module':
      return event.change === 'sold'
        ? ['coin', 1]
        : event.change === 'stored'
          ? ['cooled']
          : ['shield'];
    case 'battle':
      return event.outcome === 'won' || event.outcome === 'routed'
        ? ['goal']
        : event.outcome === 'lost'
          ? ['bad']
          : ['cooled'];
    default:
      return [event.kind];
  }
}

/**
 * Follows the snapshots and returns the cues each new one brings: its events not heard yet, an
 * encounter appearing, docking. The first snapshot sets what has already been heard.
 */
export function createSoundCues(first: GameSnapshot): (snapshot: GameSnapshot) => Cue[] {
  let heard = first.fx.at(-1)?.id ?? 0;
  let wasDocked = first.docked;
  let hadEncounter = first.encounter !== null;
  return ({ fx, docked, encounter }) => {
    const cues = fx
      .filter((event) => event.id > heard)
      .map(soundOf)
      .filter((cue): cue is Cue => cue !== null);
    heard = Math.max(heard, fx.at(-1)?.id ?? 0);
    if (docked && !wasDocked) cues.push(['dock']);
    wasDocked = docked;
    if (encounter && !hadEncounter)
      cues.push([
        encounter.kind === 'pirates' || encounter.kind === 'reprisal' || encounter.kind === 'hunter'
          ? 'alarm'
          : encounter.kind === 'vessel'
            ? 'herald'
            : 'bad'
      ]);
    hadEncounter = encounter !== null;
    return cues;
  };
}

import type { BattleEvent } from '../../domain/travel/combat';
import type { DamageType } from '../../domain/ship/modules';

export type Who = 'you' | 'foe';
export type Sound = (name: 'laser' | 'blast' | 'shield', intensity?: number) => void;

export type Beam = {
  key: number;
  from: Who;
  heavy: boolean;
  hit: boolean;
  type: DamageType;
  lane: number;
};
export type Float = { key: number; side: Who; text: string; tone: string; lane: number };

const other = (who: Who): Who => (who === 'you' ? 'foe' : 'you');
const SHOTS: readonly BattleEvent['kind'][] = ['hit', 'miss', 'intercepted'];

/**
 * Plays a battle round's events one after another in the arena: beams, floating figures, shakes
 * and flares, with sounds. Holds only what is on screen; the battle itself is in the snapshot.
 */
export class BattlePlayback {
  beams = $state<Beam[]>([]);
  floats = $state<Float[]>([]);
  shake = $state<Who | null>(null);
  flare = $state<Who | null>(null);
  fleeing = $state<Who | null>(null);
  /** A boarding party's grapple: shown while it plays. */
  grapple = $state<'ok' | 'fail' | null>(null);
  /** True while a round plays: the captain's next action waits. */
  busy = $state(false);

  #key = 0;
  #lane = 0;
  private readonly play: Sound;
  /** The damage type of a weapon on a side, for shots that carry none (misses). */
  private readonly weaponType: (who: Who, weapon: string) => DamageType;

  constructor(play: Sound, weaponType: (who: Who, weapon: string) => DamageType) {
    this.play = play;
    this.weaponType = weaponType;
  }

  /**
   * Plays `events` in order. `roll` moves the bars to the round's values (called as hits land
   * and once at the end); `done` follows once everything has played.
   */
  playRound(events: BattleEvent[], roll: () => void, done: () => void) {
    this.busy = true;
    let at = 0;
    let previous: BattleEvent | null = null;
    for (const event of events) {
      // Shots of one volley follow each other closely; a new action leaves a pause.
      const volley =
        previous &&
        previous.who === event.who &&
        SHOTS.includes(previous.kind) &&
        SHOTS.includes(event.kind);
      at += previous ? (volley ? 230 : 480) : 0;
      later(at, () => this.#playEvent(event, roll));
      previous = event;
    }
    later(at + 520, () => {
      roll();
      this.busy = false;
      done();
    });
  }

  #nextLane = () => this.#lane++ % 3;

  #pulse(side: Who, what: 'shake' | 'flare') {
    this[what] = null;
    requestAnimationFrame(() => (this[what] = side));
    later(what === 'shake' ? 450 : 600, () => {
      if (this[what] === side) this[what] = null;
    });
  }

  #float(side: Who, text: string, tone: string) {
    const f = { key: ++this.#key, side, text, tone, lane: this.#nextLane() };
    this.floats = [...this.floats, f];
    later(1300, () => (this.floats = this.floats.filter((x) => x.key !== f.key)));
  }

  #shot(event: Extract<BattleEvent, { kind: 'hit' | 'miss' | 'intercepted' }>, roll: () => void) {
    const target = other(event.who);
    const heavy = event.kind === 'hit' && event.heavy;
    const type = event.kind === 'hit' ? event.damageType : this.weaponType(event.who, event.weapon);
    const beam = {
      key: ++this.#key,
      from: event.who,
      heavy,
      hit: event.kind === 'hit',
      type,
      lane: this.#nextLane()
    };
    this.beams = [...this.beams, beam];
    later(600, () => (this.beams = this.beams.filter((b) => b.key !== beam.key)));
    this.play(heavy || type === 'explosive' ? 'blast' : 'laser', heavy ? 2 : 1);
    later(type === 'explosive' ? 320 : 180, () => {
      if (event.kind === 'miss') return this.#float(target, 'miss', 'miss');
      if (event.kind === 'intercepted') {
        this.play('shield');
        return this.#float(target, 'shot down!', 'intercept');
      }
      if (event.shield > 0) {
        this.play('shield');
        this.#pulse(target, 'flare');
        this.#float(target, `−${event.shield} ⛨`, 'shield');
      }
      if (event.damage > 0) {
        this.#pulse(target, 'shake');
        const mark = event.crit ? ' crit!' : heavy ? '!' : '';
        later(event.shield > 0 ? 140 : 0, () =>
          this.#float(target, `−${event.damage}${mark}`, heavy || event.crit ? 'heavy' : 'hull')
        );
      }
      roll();
    });
  }

  #playEvent(event: BattleEvent, roll: () => void) {
    const target = other(event.who);
    switch (event.kind) {
      case 'hit':
      case 'miss':
      case 'intercepted':
        return this.#shot(event, roll);
      case 'brace':
        this.play('shield');
        this.#pulse(event.who, 'flare');
        if (event.shield > 0) this.#float(event.who, `+${event.shield} ⛨`, 'shield');
        this.#float(event.who, event.who === 'you' ? '+2 ⚡ braced' : 'braced', 'charge');
        return roll();
      case 'flee':
        if (event.ok) this.fleeing = event.who;
        else this.#float(event.who, 'no escape!', 'miss');
        return;
      case 'jammed':
        return this.#float(event.who, 'guns jammed', 'jam');
      case 'jam':
        this.play('shield', 0.6);
        return this.#float(target, 'ϟ jammed!', 'jam');
      case 'disable':
        this.play('blast', 1);
        this.#pulse(target, 'shake');
        return this.#float(target, `${event.subsystem} offline!`, 'disable');
      case 'repair':
        this.#float(event.who, `+${event.hull} 🔧`, 'repair');
        return roll();
      case 'idle':
        return this.#float(event.who, 'reloading', 'miss');
      case 'board': {
        const { ok } = event;
        this.grapple = ok ? 'ok' : 'fail';
        this.play(ok ? 'shield' : 'blast', 1);
        later(380, () => {
          this.#float('foe', ok ? 'boarded!' : 'repelled!', ok ? 'heavy' : 'miss');
          if (!ok) this.#pulse('you', 'shake');
        });
        later(ok ? 1400 : 700, () => (this.grapple = null));
        return;
      }
    }
  }
}

function later(ms: number, fn: () => void) {
  setTimeout(fn, ms);
}

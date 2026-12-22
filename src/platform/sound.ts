/**
 * Synthesized sound effects: WebAudio oscillators and noise, no audio files. The context starts
 * on the first user gesture (browsers refuse audio before one). Muting is remembered.
 */
export type SoundName =
  | 'click'
  | 'coin'
  | 'loss'
  | 'goal'
  | 'rank'
  | 'discovery'
  | 'contract'
  | 'good'
  | 'bad'
  | 'streak'
  | 'cooled'
  | 'jump'
  | 'dock'
  | 'alarm'
  | 'cache'
  | 'herald'
  | 'laser'
  | 'blast'
  | 'shield';

export type Sound = {
  play: (name: SoundName, intensity?: number) => void;
  readonly muted: boolean;
  setMuted: (muted: boolean) => void;
  /** Starts the audio context; call from a user gesture. */
  unlock: () => void;
};

const MUTE_KEY = 'space-trader:muted';
const MASTER_VOLUME = 0.28;

/** Note frequency, in hertz, `semitones` above A4. */
const note = (semitones: number) => 440 * 2 ** (semitones / 12);

export function createSound(store: Pick<Storage, 'getItem' | 'setItem'> | null): Sound {
  let context: AudioContext | null = null;
  let master: GainNode | null = null;
  let muted = store?.getItem(MUTE_KEY) === '1';

  function ensure(): { ctx: AudioContext; out: GainNode } | null {
    if (typeof AudioContext === 'undefined') return null;
    if (!context) {
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = MASTER_VOLUME;
      master.connect(context.destination);
    }
    if (context.state === 'suspended') void context.resume();
    return { ctx: context, out: master! };
  }

  /** One enveloped oscillator note. */
  function tone(
    { ctx, out }: { ctx: AudioContext; out: GainNode },
    freq: number,
    at: number,
    duration: number,
    {
      type = 'sine',
      volume = 0.5,
      slideTo
    }: { type?: OscillatorType; volume?: number; slideTo?: number } = {}
  ) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + at;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain).connect(out);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  /** A burst of filtered noise, swept from one cutoff to another. */
  function noise(
    { ctx, out }: { ctx: AudioContext; out: GainNode },
    at: number,
    duration: number,
    {
      from = 400,
      to = 4000,
      volume = 0.3,
      q = 1
    }: { from?: number; to?: number; volume?: number; q?: number } = {}
  ) {
    const length = Math.ceil(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = q;
    const start = ctx.currentTime + at;
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(to, start + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + duration * 0.3);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    src.connect(filter).connect(gain).connect(out);
    src.start(start);
  }

  const SOUNDS: Record<
    SoundName,
    (a: { ctx: AudioContext; out: GainNode }, intensity: number) => void
  > = {
    click: (a) => tone(a, 1400, 0, 0.04, { type: 'triangle', volume: 0.12 }),
    coin: (a, n) => {
      const lift = Math.min(12, Math.floor(n));
      tone(a, note(19 + lift), 0, 0.12, { type: 'square', volume: 0.12 });
      tone(a, note(26 + lift), 0.07, 0.3, { type: 'square', volume: 0.12 });
    },
    loss: (a) => tone(a, note(-5), 0, 0.3, { type: 'triangle', volume: 0.3, slideTo: note(-12) }),
    goal: (a) =>
      [0, 4, 7, 12].forEach((s, i) =>
        tone(a, note(15 + s), i * 0.08, 0.35, { type: 'triangle', volume: 0.3 })
      ),
    rank: (a) => {
      [0, 4, 7, 12, 16, 19, 24].forEach((s, i) =>
        tone(a, note(10 + s), i * 0.07, 0.6, { type: 'sawtooth', volume: 0.08 })
      );
      [0, 4, 7].forEach((s) => tone(a, note(22 + s), 0.55, 1.2, { type: 'triangle', volume: 0.2 }));
      noise(a, 0.5, 1.2, { from: 6000, to: 12000, volume: 0.05, q: 0.5 });
    },
    discovery: (a) => {
      tone(a, note(19), 0, 0.6, { volume: 0.2 });
      tone(a, note(26), 0.12, 0.8, { volume: 0.15 });
      tone(a, note(31), 0.24, 1, { volume: 0.1 });
    },
    contract: (a) => {
      noise(a, 0, 0.08, { from: 3000, to: 5000, volume: 0.2, q: 4 });
      [0, 7, 12, 16].forEach((s, i) =>
        tone(a, note(17 + s), 0.05 + i * 0.06, 0.4, { type: 'square', volume: 0.09 })
      );
    },
    good: (a) => {
      tone(a, note(12), 0, 0.2, { type: 'triangle', volume: 0.25 });
      tone(a, note(19), 0.1, 0.35, { type: 'triangle', volume: 0.25 });
    },
    bad: (a) => {
      tone(a, 90, 0, 0.45, { type: 'sawtooth', volume: 0.25, slideTo: 40 });
      noise(a, 0, 0.4, { from: 1500, to: 200, volume: 0.35 });
    },
    streak: (a, n) => {
      noise(a, 0, 0.35, { from: 300, to: 3000, volume: 0.12, q: 2 });
      tone(a, note(7 + Math.min(n, 10) * 2), 0.15, 0.3, { type: 'triangle', volume: 0.25 });
    },
    cooled: (a) => noise(a, 0, 0.6, { from: 2500, to: 300, volume: 0.12 }),
    jump: (a) => {
      tone(a, 80, 0, 0.6, { type: 'sawtooth', volume: 0.12, slideTo: 600 });
      noise(a, 0.45, 0.7, { from: 200, to: 6000, volume: 0.25, q: 0.7 });
    },
    dock: (a) => {
      tone(a, 220, 0, 0.12, { type: 'square', volume: 0.1, slideTo: 110 });
      noise(a, 0.08, 0.15, { from: 800, to: 300, volume: 0.15 });
    },
    cache: (a) => {
      [0, 5, 9, 12, 17].forEach((s, i) =>
        tone(a, note(24 + s), i * 0.045, 0.25, { type: 'sine', volume: 0.16 })
      );
    },
    laser: (a) => {
      tone(a, 1800, 0, 0.18, { type: 'sawtooth', volume: 0.08, slideTo: 300 });
      noise(a, 0, 0.1, { from: 4000, to: 1500, volume: 0.06, q: 3 });
    },
    blast: (a, n) => {
      noise(a, 0, 0.5 + 0.3 * Math.min(2, n), { from: 900, to: 80, volume: 0.4 });
      tone(a, 70, 0, 0.5, { type: 'sine', volume: 0.3, slideTo: 30 });
    },
    shield: (a) => {
      tone(a, note(24), 0, 0.25, { type: 'sine', volume: 0.12, slideTo: note(31) });
      noise(a, 0, 0.2, { from: 6000, to: 9000, volume: 0.05, q: 6 });
    },
    herald: (a) => {
      tone(a, note(7), 0, 0.18, { type: 'sawtooth', volume: 0.07 });
      tone(a, note(12), 0.16, 0.5, { type: 'sawtooth', volume: 0.07 });
      tone(a, note(19), 0.16, 0.5, { type: 'triangle', volume: 0.12 });
    },
    alarm: (a) => {
      for (let i = 0; i < 3; i++) {
        tone(a, 660, i * 0.3, 0.14, { type: 'square', volume: 0.12 });
        tone(a, 440, i * 0.3 + 0.15, 0.14, { type: 'square', volume: 0.12 });
      }
    }
  };

  return {
    play(name, intensity = 1) {
      if (muted) return;
      const audio = ensure();
      if (audio) SOUNDS[name](audio, intensity);
    },
    get muted() {
      return muted;
    },
    setMuted(value) {
      muted = value;
      try {
        store?.setItem(MUTE_KEY, value ? '1' : '0');
      } catch {
        // Storage may be full or refused: the setting just will not stick.
      }
    },
    unlock() {
      if (!muted) ensure();
    }
  };
}

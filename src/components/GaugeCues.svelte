<script lang="ts">
  import { untrack } from 'svelte';
  import { cuesBetween, type Cue, type Gauges } from './cues';

  /**
   * Plays the cues of every snapshot change (see `cues.ts`) above everything else, dialogs
   * included: motes fly from the ship into a gauge for a gain and tumble out of it for a loss, a
   * ring flares where they land, and a hit outside battle reddens the screen's edges. Shape and
   * colour say what changed: round gold coins, square cells of gas, diamonds in a faction's
   * colour, red shards off the hull. No words, no figures.
   */
  let { gauges }: { gauges: Gauges } = $props();

  type Point = { x: number; y: number };
  type Shape = 'coin' | 'cell' | 'gem' | 'shard';

  /** One thing on screen, animated once by CSS: a mote, a ring or the edge glow. */
  type Spark = {
    key: number;
    kind: 'in' | 'out' | 'flare' | 'implode' | 'hit';
    shape: Shape;
    at: Point;
    /** Where the spark travels, relative to `at`. */
    by: Point;
    color: string;
    delay: number;
    /** Size in pixels (motes, rings) or strength from 0 to 1 (the edge glow). */
    size: number;
    /** Turn of a mote, in degrees. */
    turn: number;
  };
  let sparks = $state<Spark[]>([]);
  let key = 0;

  function spark(fields: Partial<Spark> & Pick<Spark, 'kind' | 'at' | 'color'>): Spark {
    return { key: ++key, shape: 'coin', by: { x: 0, y: 0 }, delay: 0, size: 0, turn: 0, ...fields };
  }

  /**
   * Where a gauge sits on screen: the first of `names` (`data-cue` words) shown in an open dialog,
   * where the eye is while docked, else in the HUD; null when none is on screen.
   */
  function anchor(...names: string[]): Point | null {
    const dialogs = [...document.querySelectorAll('dialog[open]')].reverse();
    for (const scope of [...dialogs, document])
      for (const name of names) {
        const box = scope.querySelector(`[data-cue~="${name}"]`)?.getBoundingClientRect();
        if (box && box.width > 0)
          return { x: box.left + Math.min(box.width / 2, 24), y: box.top + box.height / 2 };
      }
    return null;
  }

  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const jitter = (spread: number) => (Math.random() - 0.5) * spread;

  /**
   * Where gains come from: the ship (its system on the map), as the canvas reports it, kept on
   * screen; the middle of the screen if the canvas says nothing.
   */
  function origin(): Point {
    const canvas = document.querySelector<HTMLElement>('[data-testid="game-canvas"]');
    const [x = NaN, y = NaN] = (canvas?.dataset.ship ?? '').split(',').map(Number);
    const box = canvas?.getBoundingClientRect();
    if (!box || !Number.isFinite(x) || !Number.isFinite(y))
      return { x: window.innerWidth / 2, y: window.innerHeight * 0.55 };
    const margin = 40;
    return {
      x: clamp(box.left + x, margin, window.innerWidth - margin),
      y: clamp(box.top + y, margin * 3, window.innerHeight - margin)
    };
  }

  /** Flight time of a mote into its gauge, and the gap between motes. */
  const FLIGHT = 700;
  const STAGGER = 45;
  const SIZES: Record<Shape, number> = { coin: 6, cell: 6, gem: 10, shard: 8 };

  /** Motes fly from the ship into `to` on a slight arc; a ring flares as they land. */
  function gather(to: Point, shape: Shape, colors: string[], ring: number, delay: number) {
    const from = origin();
    const fresh = colors.map((color, i) => {
      const at = { x: from.x + jitter(36), y: from.y + jitter(36) };
      const by = { x: to.x - at.x, y: to.y - at.y };
      const size = SIZES[shape] + Math.random();
      return spark({ kind: 'in', shape, at, by, color, size, delay: delay + i * STAGGER });
    });
    const landed = delay + FLIGHT * 0.85 + (colors.length - 1) * STAGGER;
    fresh.push(
      spark({ kind: 'flare', at: to, color: colors[0] ?? 'var(--text)', size: ring, delay: landed })
    );
    return fresh;
  }

  /** The gauge at `from` gives way: a ring closes in on it and motes tumble out and fall. */
  function spill(from: Point, shape: Shape, colors: string[], ring: number, delay: number) {
    const color = colors[0] ?? 'var(--text)';
    const fresh = [spark({ kind: 'implode', at: from, color, size: ring, delay })];
    colors.forEach((c, i) => {
      const by = { x: jitter(70), y: 70 + Math.random() * 60 };
      const turn = jitter(540);
      const size = SIZES[shape];
      fresh.push(
        spark({
          kind: 'out',
          shape,
          at: from,
          by,
          color: c,
          size,
          turn,
          delay: delay + 80 + i * STAGGER
        })
      );
    });
    return fresh;
  }

  /** A ring as wide as the change was large. */
  const ringFor = (motes: number) => 20 + motes * 5;

  function sparksFor(cue: Cue, delay: number): Spark[] {
    switch (cue.kind) {
      case 'credits': {
        const at = anchor('credits');
        if (!at) return [];
        const colors = Array<string>(cue.motes).fill(cue.up ? 'var(--gold)' : 'var(--bad)');
        const ring = ringFor(cue.motes);
        return cue.up
          ? gather(at, 'coin', colors, ring, delay)
          : spill(at, 'coin', colors, ring, 0);
      }
      case 'hold':
        return cue.loads.flatMap((load, i) => {
          const at = anchor(...(load.resource ? [`hold-${load.resource}`] : []), 'hold');
          const colors = Array<string>(load.motes).fill(load.color);
          return at ? gather(at, 'cell', colors, ringFor(load.motes), delay + i * 120) : [];
        });
      case 'favour': {
        const at = anchor(`favour-${cue.factionId}`, 'favour');
        if (!at) return [];
        const colors = Array<string>(cue.motes).fill(cue.color);
        const ring = ringFor(cue.motes) + 10;
        return cue.up ? gather(at, 'gem', colors, ring, delay) : spill(at, 'gem', colors, ring, 0);
      }
      case 'hull': {
        const hit = spark({
          kind: 'hit',
          at: { x: 0, y: 0 },
          color: 'var(--bad)',
          size: cue.strength
        });
        const at = anchor('hull');
        return at
          ? [hit, ...spill(at, 'shard', Array<string>(4).fill('var(--bad)'), 30, 0)]
          : [hit];
      }
    }
  }

  let layer: HTMLDivElement;
  /** In the top layer, above modal dialogs; shown again to rise above any opened since. */
  function raise() {
    if (!layer?.showPopover) return;
    if (layer.matches(':popover-open')) layer.hidePopover();
    layer.showPopover();
  }

  let last: Gauges = untrack(() => gauges);
  $effect(() => {
    const next = gauges;
    const cues = cuesBetween(last, next);
    last = next;
    if (cues.length === 0) return;
    // A fight's spoils wait for its result to show, so they land on its figures.
    untrack(() =>
      next.inBattle ? whenShown('dialog[open] .result', RESULT_WAIT, () => play(cues)) : play(cues)
    );
  });

  /** How long the spoils of a fight wait for its result, in milliseconds. */
  const RESULT_WAIT = 2500;

  /** Runs `then` once `selector` is on screen, or after `timeout` ms if it never is. */
  function whenShown(selector: string, timeout: number, then: () => void) {
    const start = performance.now();
    const check = () => {
      if (document.querySelector(selector) || performance.now() - start > timeout) then();
      else setTimeout(check, 100);
    };
    check();
  }

  function play(cues: Cue[]) {
    // Gains queue one after another so each gauge is seen to fill; losses strike at once.
    const fresh = cues.flatMap((cue, i) => sparksFor(cue, i * 220));
    if (fresh.length === 0) return;
    raise();
    sparks = [...sparks, ...fresh];
    const keys = new Set(fresh.map((s) => s.key));
    const end = Math.max(...fresh.map((s) => s.delay)) + 1200;
    setTimeout(() => (sparks = sparks.filter((s) => !keys.has(s.key))), end);
  }
</script>

<div class="cues" popover="manual" aria-hidden="true" bind:this={layer}>
  {#each sparks as s (s.key)}
    <span
      class="spark {s.kind}"
      style:left="{s.at.x}px"
      style:top="{s.at.y}px"
      style:--dx="{s.by.x}px"
      style:--dy="{s.by.y}px"
      style:--c={s.color}
      style:--size="{s.size}px"
      style:--strength={s.size}
      style:--turn="{s.turn}deg"
      style:--delay="{s.delay}ms"
    >
      {#if s.kind === 'in' || s.kind === 'out'}<i class={s.shape}></i>{/if}
    </span>
  {/each}
</div>

<style>
  .cues {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    margin: 0;
    padding: 0;
    border: 0;
    overflow: hidden;
    background: transparent;
    pointer-events: none;
  }
  .spark {
    position: fixed;
    opacity: 0;
    animation-delay: var(--delay);
    animation-fill-mode: forwards;
  }
  i {
    display: block;
    width: var(--size);
    height: var(--size);
    margin: calc(var(--size) / -2) 0 0 calc(var(--size) / -2);
    background: var(--c);
  }
  /* The shapes: what changed, before its colour is even seen. */
  .coin {
    border-radius: 50%;
  }
  .cell {
    border-radius: 1px;
  }
  .gem {
    clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
  }
  .shard {
    clip-path: polygon(50% 0, 100% 100%, 0 70%);
  }
  /* Across with one easing, up with another: the mote swings in on an arc. */
  .in {
    animation-name: fly-across;
    animation-duration: 0.7s;
    animation-timing-function: cubic-bezier(0.55, 0, 0.75, 0.6);
  }
  .in i {
    animation: fly-up 0.7s cubic-bezier(0.25, 0.4, 0.45, 1) var(--delay) forwards;
  }
  .out {
    animation-name: fall-out;
    animation-duration: 0.9s;
    animation-timing-function: cubic-bezier(0.3, 0, 0.8, 0.6);
  }
  .out i {
    animation: tumble 0.9s linear var(--delay) forwards;
  }
  .flare,
  .implode {
    width: var(--size);
    height: var(--size);
    margin: calc(var(--size) / -2) 0 0 calc(var(--size) / -2);
    border: 1.5px solid var(--c);
    border-radius: 50%;
  }
  .flare {
    animation-name: flare;
    animation-duration: 0.6s;
    animation-timing-function: var(--ease-out);
  }
  .implode {
    animation-name: implode;
    animation-duration: 0.45s;
    animation-timing-function: ease-in;
  }
  .hit {
    inset: 0;
    box-shadow: inset 0 0 calc(40px + 80px * var(--strength)) 0
      color-mix(in srgb, var(--c) calc(25% + 35% * var(--strength)), transparent);
    animation-name: hit;
    animation-duration: 0.7s;
    animation-timing-function: ease-out;
  }
  /*
   * Without motion nothing flies: the gauge's ring and the edge glow just fade in place (the
   * global reduced-motion rule would cut them to nothing, so these set their own durations).
   */
  @media (prefers-reduced-motion: reduce) {
    .cues .in,
    .cues .out {
      display: none;
    }
    .cues .flare,
    .cues .implode {
      animation-name: fade-ring !important;
      animation-duration: 0.9s !important;
    }
    .cues .hit {
      animation-duration: 0.9s !important;
    }
  }
  @keyframes fade-ring {
    0%,
    100% {
      opacity: 0;
    }
    30% {
      opacity: 1;
    }
  }
  @keyframes fly-across {
    0% {
      opacity: 0;
      transform: translateX(0);
    }
    15%,
    85% {
      opacity: 1;
    }
    100% {
      opacity: 0;
      transform: translateX(var(--dx));
    }
  }
  @keyframes fly-up {
    100% {
      transform: translateY(var(--dy)) scale(0.6);
    }
  }
  @keyframes fall-out {
    0% {
      opacity: 1;
      transform: translate(0, 0);
    }
    100% {
      opacity: 0;
      transform: translate(var(--dx), var(--dy)) scale(0.5);
    }
  }
  @keyframes tumble {
    100% {
      transform: rotate(var(--turn));
    }
  }
  @keyframes flare {
    0% {
      opacity: 0.9;
      transform: scale(0.3);
    }
    100% {
      opacity: 0;
      transform: scale(1.6);
    }
  }
  @keyframes implode {
    0% {
      opacity: 0;
      transform: scale(1.8);
    }
    40% {
      opacity: 0.9;
    }
    100% {
      opacity: 0;
      transform: scale(0.2);
    }
  }
  @keyframes hit {
    0% {
      opacity: 0;
    }
    12% {
      opacity: 1;
    }
    100% {
      opacity: 0;
    }
  }
</style>

<script lang="ts">
  import { untrack } from 'svelte';
  import { cuesBetween, type Cue, type Gauges } from './cues';

  /**
   * Plays the cues of every snapshot change (see `cues.ts`) above everything else, dialogs
   * included: motes fly into a gauge for a gain and tumble out of it for a loss, a ring flares
   * where they land, and a hit outside battle reddens the screen's edges. No words, no figures.
   */
  let { gauges }: { gauges: Gauges } = $props();

  /** One shape on screen: a mote, a ring or the edge glow, each animated once by CSS. */
  type Spark = {
    key: number;
    kind: 'in' | 'out' | 'flare' | 'implode' | 'hit';
    x: number;
    y: number;
    dx: number;
    dy: number;
    color: string;
    delay: number;
    /** Size in pixels (motes, rings) or strength from 0 to 1 (the edge glow). */
    size: number;
  };
  let sparks = $state<Spark[]>([]);
  let key = 0;

  /** Where a gauge sits on screen, or null when the HUD is not there. */
  function anchor(selector: string): { x: number; y: number } | null {
    const box = document.querySelector(selector)?.getBoundingClientRect();
    if (!box || box.width === 0) return null;
    return { x: box.left + Math.min(box.width / 2, 24), y: box.top + box.height / 2 };
  }

  const ANCHORS = {
    credits: '[data-testid="credits"] + span',
    hull: '[data-testid="hull"]',
    hold: '[data-testid="cargo"]',
    favour: '.hud .realm, [data-testid="system-name"]'
  } as const;

  /** Flight time of a mote into its gauge, and the gap between motes. */
  const FLIGHT = 700;
  const STAGGER = 45;

  /** Motes of `colors` fly from the middle of the screen into `to`; a ring flares as they land. */
  function gather(to: { x: number; y: number }, colors: string[], ring: number, delay: number) {
    const fresh: Spark[] = colors.map((color, i) => {
      const x = window.innerWidth / 2 + (Math.random() - 0.5) * 90;
      const y = window.innerHeight * 0.55 + (Math.random() - 0.5) * 60;
      const size = 5 + Math.random() * 2;
      return {
        key: ++key,
        kind: 'in',
        x,
        y,
        dx: to.x - x,
        dy: to.y - y,
        color,
        size,
        delay: delay + i * STAGGER
      };
    });
    const landed = delay + FLIGHT * 0.85 + (colors.length - 1) * STAGGER;
    fresh.push({
      key: ++key,
      kind: 'flare',
      ...to,
      dx: 0,
      dy: 0,
      color: colors[0] ?? 'var(--text)',
      size: ring,
      delay: landed
    });
    return fresh;
  }

  /** The gauge at `from` gives way: a ring closes in on it and motes tumble out and fall. */
  function spill(from: { x: number; y: number }, colors: string[], ring: number) {
    const fresh: Spark[] = [
      {
        key: ++key,
        kind: 'implode',
        ...from,
        dx: 0,
        dy: 0,
        color: colors[0] ?? 'var(--text)',
        size: ring,
        delay: 0
      }
    ];
    colors.forEach((color, i) => {
      const dx = (Math.random() - 0.5) * 70;
      const dy = 70 + Math.random() * 60;
      fresh.push({
        key: ++key,
        kind: 'out',
        ...from,
        dx,
        dy,
        color,
        size: 5,
        delay: 80 + i * STAGGER
      });
    });
    return fresh;
  }

  function sparksFor(cue: Cue, delay: number): Spark[] {
    switch (cue.kind) {
      case 'credits': {
        const at = anchor(ANCHORS.credits);
        if (!at) return [];
        const colors = Array<string>(cue.motes).fill(cue.up ? 'var(--gold)' : 'var(--bad)');
        return cue.up ? gather(at, colors, 34, delay) : spill(at, colors, 34);
      }
      case 'hold': {
        const at = anchor(ANCHORS.hold);
        return at ? gather(at, cue.colors, 30, delay) : [];
      }
      case 'favour': {
        const at = anchor(ANCHORS.favour);
        if (!at) return [];
        const colors = Array<string>(5).fill(cue.color);
        return cue.up ? gather(at, colors, 44, delay) : spill(at, colors, 44);
      }
      case 'hull': {
        const at = anchor(ANCHORS.hull);
        const hit: Spark = {
          key: ++key,
          kind: 'hit',
          x: 0,
          y: 0,
          dx: 0,
          dy: 0,
          color: 'var(--bad)',
          size: cue.strength,
          delay: 0
        };
        return at ? [hit, ...spill(at, Array<string>(3).fill('var(--bad)'), 30)] : [hit];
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
    untrack(() => {
      // Gains queue one after another so each gauge is seen to fill; losses strike at once.
      const fresh = cues.flatMap((cue, i) => sparksFor(cue, i * 220));
      if (fresh.length === 0) return;
      raise();
      sparks = [...sparks, ...fresh];
      const keys = new Set(fresh.map((s) => s.key));
      const end = Math.max(...fresh.map((s) => s.delay)) + 1200;
      setTimeout(() => (sparks = sparks.filter((s) => !keys.has(s.key))), end);
    });
  });
</script>

<div class="cues" popover="manual" aria-hidden="true" bind:this={layer}>
  {#each sparks as s (s.key)}
    <span
      class="spark {s.kind}"
      style:left="{s.x}px"
      style:top="{s.y}px"
      style:--dx="{s.dx}px"
      style:--dy="{s.dy}px"
      style:--c={s.color}
      style:--size="{s.size}px"
      style:--strength={s.size}
      style:--delay="{s.delay}ms"
    ></span>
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
  .in,
  .out {
    width: var(--size);
    height: var(--size);
    margin: calc(var(--size) / -2) 0 0 calc(var(--size) / -2);
    border-radius: 50%;
    background: var(--c);
  }
  .in {
    animation-name: fly-in;
    animation-duration: 0.7s;
    animation-timing-function: cubic-bezier(0.5, 0, 0.7, 1);
  }
  .out {
    animation-name: fall-out;
    animation-duration: 0.9s;
    animation-timing-function: cubic-bezier(0.3, 0, 0.8, 0.6);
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
    animation-name: hit;
    animation-duration: 0.7s;
    animation-timing-function: ease-out;
  }
  @keyframes fly-in {
    0% {
      opacity: 0;
      transform: translate(0, 0);
    }
    15%,
    85% {
      opacity: 1;
    }
    100% {
      opacity: 0;
      transform: translate(var(--dx), var(--dy)) scale(0.6);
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
      box-shadow: inset 0 0 0 0 transparent;
    }
    12% {
      opacity: 1;
      box-shadow: inset 0 0 calc(40px + 80px * var(--strength)) 0
        color-mix(in srgb, var(--c) calc(25% + 35% * var(--strength)), transparent);
    }
    100% {
      opacity: 0;
      box-shadow: inset 0 0 calc(40px + 80px * var(--strength)) 0
        color-mix(in srgb, var(--c) calc(25% + 35% * var(--strength)), transparent);
    }
  }
</style>

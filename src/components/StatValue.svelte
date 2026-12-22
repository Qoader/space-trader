<script lang="ts">
  import { untrack } from 'svelte';
  import { Tween } from 'svelte/motion';
  import { cubicOut } from 'svelte/easing';

  /** A number that rolls to its new value, flashes and floats the difference when it changes. */
  let {
    value,
    format = (n: number) => String(Math.round(n)),
    /** Whether a rise is good news (green) or bad (red). */
    higherIsBetter = true
  }: { value: number; format?: (n: number) => string; higherIsBetter?: boolean } = $props();

  const shown = new Tween(
    untrack(() => value),
    { duration: 520, easing: cubicOut }
  );
  let flash = $state<'good' | 'bad' | null>(null);
  let deltas = $state<{ key: number; text: string; tone: 'good' | 'bad' }[]>([]);
  let last = untrack(() => value);
  let key = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  $effect(() => {
    const next = value;
    if (next === last) return;
    const up = next > last;
    const tone: 'good' | 'bad' = up === higherIsBetter ? 'good' : 'bad';
    const diff = format(Math.abs(next - last));
    last = next;
    shown.target = next;
    untrack(() => {
      flash = null;
      requestAnimationFrame(() => (flash = tone));
      clearTimeout(timer);
      timer = setTimeout(() => (flash = null), 700);
      const d = { key: ++key, text: `${up ? '+' : '−'}${diff}`, tone };
      deltas = [...deltas, d];
      setTimeout(() => (deltas = deltas.filter((x) => x.key !== d.key)), 1100);
    });
  });
</script>

<span class="stat-value" class:flash-good={flash === 'good'} class:flash-bad={flash === 'bad'}>
  {format(shown.current)}
  {#each deltas as d (d.key)}
    <span class="stat-delta tone-{d.tone}" aria-hidden="true">{d.text}</span>
  {/each}
</span>

<style>
  .stat-value {
    position: relative;
    display: inline-block;
    font-variant-numeric: tabular-nums;
    transition: color 0.3s;
  }
  .flash-good {
    animation: pop 0.6s var(--ease-spring, ease-out);
    color: var(--good, #5fd38d);
  }
  .flash-bad {
    animation: pop 0.6s var(--ease-spring, ease-out);
    color: var(--bad, #ff6a7a);
  }
  .stat-delta {
    position: absolute;
    left: 100%;
    top: -0.2em;
    margin-left: 0.2em;
    font-size: 0.75em;
    font-weight: 700;
    white-space: nowrap;
    pointer-events: none;
    animation: rise 1.1s ease-out forwards;
  }
  .tone-good {
    color: var(--good, #5fd38d);
  }
  .tone-bad {
    color: var(--bad, #ff6a7a);
  }
  @keyframes pop {
    30% {
      transform: scale(1.25);
    }
  }
  @keyframes rise {
    from {
      transform: translateY(4px);
      opacity: 0;
    }
    20% {
      opacity: 1;
    }
    to {
      transform: translateY(-14px);
      opacity: 0;
    }
  }
</style>

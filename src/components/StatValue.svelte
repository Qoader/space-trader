<script lang="ts">
  import { untrack } from 'svelte';
  import { Tween } from 'svelte/motion';
  import { cubicOut } from 'svelte/easing';

  /** A number that rolls to its new value, tinted briefly by whether the change is good news. */
  let {
    value,
    format = (n: number) => String(Math.round(n)),
    /** Whether a rise is good news (green) or bad (red). */
    higherIsBetter = true
  }: { value: number; format?: (n: number) => string; higherIsBetter?: boolean } = $props();

  const shown = new Tween(
    untrack(() => value),
    { duration: 400, easing: cubicOut }
  );
  let tone = $state<'good' | 'bad' | null>(null);
  let last = untrack(() => value);
  let timer: ReturnType<typeof setTimeout> | undefined;

  $effect(() => {
    const next = value;
    if (next === last) return;
    const up = next > last;
    last = next;
    shown.target = next;
    untrack(() => {
      tone = up === higherIsBetter ? 'good' : 'bad';
      clearTimeout(timer);
      timer = setTimeout(() => (tone = null), 900);
    });
  });
</script>

<span class="stat-value" class:good={tone === 'good'} class:bad={tone === 'bad'}>
  {format(shown.current)}
</span>

<style>
  .stat-value {
    font-variant-numeric: tabular-nums;
    transition: color 0.4s;
  }
  .good {
    color: var(--good);
  }
  .bad {
    color: var(--bad);
  }
</style>

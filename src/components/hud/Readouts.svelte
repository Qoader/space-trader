<script lang="ts">
  import { fmt } from '../format';
  import { Tween } from 'svelte/motion';
  import { cubicOut } from 'svelte/easing';
  import { holdUsed, type Ship, type ShipStats } from '../../domain/ship/ship';

  /** Credits, hull and hold at a glance; credits roll and figures flash as they change. */
  let {
    ship,
    stats,
    income,
    wages
  }: {
    ship: Ship;
    stats: ShipStats;
    /** Dividends and crew wages per jump. */
    income: number;
    wages: number;
  } = $props();

  // The shown credits roll toward the real figure; the test id carries the exact value.
  const shownCredits = new Tween(0, { duration: 650, easing: cubicOut });
  let creditsPulse = $state<'up' | 'down' | null>(null);
  let lastCredits: number | null = null;
  let pulseTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const credits = ship.credits;
    if (lastCredits === null) shownCredits.set(credits, { duration: 0 });
    else if (credits !== lastCredits) {
      shownCredits.target = credits;
      creditsPulse = credits > lastCredits ? 'up' : 'down';
      clearTimeout(pulseTimer);
      pulseTimer = setTimeout(() => (creditsPulse = null), 700);
    }
    lastCredits = credits;
  });

  let hullHit = $state(false);
  let lastHull: number | null = null;
  $effect(() => {
    const hull = ship.hull;
    if (lastHull !== null && hull < lastHull) {
      hullHit = false;
      requestAnimationFrame(() => (hullHit = true));
      setTimeout(() => (hullHit = false), 800);
    }
    lastHull = hull;
  });

  const cargo = $derived(holdUsed(ship));
  const hullPct = $derived(Math.round((ship.hull / stats.maxHull) * 100));
</script>

<dl class="readouts">
  <div class:up={creditsPulse === 'up'} class:down={creditsPulse === 'down'}>
    <dt>Credits</dt>
    <dd>
      <span class="sr-only" data-testid="credits">{ship.credits}</span>
      <span aria-hidden="true">{fmt(shownCredits.current)}</span>
      {#if income > 0}
        <small class="good" title="Dividends per jump">+{income}</small>
      {/if}
      {#if wages > 0}
        <small title="Crew wages per jump">−{wages}</small>
      {/if}
    </dd>
  </div>
  <div class:warn={hullPct < 50} class:down={hullHit}>
    <dt>Hull</dt>
    <dd data-testid="hull">{hullPct}%</dd>
  </div>
  <div class:full={cargo >= stats.cargoCapacity}>
    <dt>Hold</dt>
    <dd data-testid="cargo">{cargo}/{stats.cargoCapacity}</dd>
  </div>
</dl>

<style>
  .readouts {
    display: flex;
    gap: var(--space-6);
    margin: 0;
  }
  dt {
    color: var(--faint);
    font-size: 0.62rem;
    font-weight: 500;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }
  dd {
    margin: 0;
    font-size: 1.05rem;
    transition: color 0.3s;
  }
  small {
    margin-left: var(--space-1);
    font-size: 0.7rem;
  }
  .up dd {
    color: var(--good);
  }
  .down dd,
  .warn dd {
    color: var(--bad);
  }
  .full dd {
    color: var(--gold);
  }
</style>

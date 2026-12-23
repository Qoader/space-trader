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

  /** Restarts a one-off class animation: off, then on again next frame, then off. */
  function flash(set: (on: boolean) => void, ms: number) {
    set(false);
    requestAnimationFrame(() => set(true));
    setTimeout(() => set(false), ms);
  }

  let hullHit = $state(false);
  let lastHull: number | null = null;
  $effect(() => {
    const hull = ship.hull;
    if (lastHull !== null && hull < lastHull) flash((on) => (hullHit = on), 800);
    lastHull = hull;
  });

  const cargo = $derived(holdUsed(ship));

  // The hold swells as cargo lands in it (the motes arrive about half a second later).
  let holdFilled = $state(false);
  let lastCargo: number | null = null;
  $effect(() => {
    const used = cargo;
    if (lastCargo !== null && used > lastCargo)
      setTimeout(() => flash((on) => (holdFilled = on), 500), 550);
    lastCargo = used;
  });
  const hullPct = $derived(Math.round((ship.hull / stats.maxHull) * 100));
</script>

<dl class="readouts">
  <div class:up={creditsPulse === 'up'} class:down={creditsPulse === 'down'}>
    <dt>Credits</dt>
    <dd>
      <span class="sr-only" data-testid="credits">{ship.credits}</span>
      <span aria-hidden="true" data-cue="credits">{fmt(shownCredits.current)}</span>
      {#if income > 0}
        <small class="good" title="Dividends per jump">+{income}</small>
      {/if}
      {#if wages > 0}
        <small title="Crew wages per jump">−{wages}</small>
      {/if}
    </dd>
  </div>
  <div class:warn={hullPct < 50} class:down={hullHit} class:hit={hullHit}>
    <dt>Hull</dt>
    <dd data-testid="hull" data-cue="hull">{hullPct}%</dd>
  </div>
  <div class:full={cargo >= stats.cargoCapacity} class:filled={holdFilled}>
    <dt>Hold</dt>
    <dd data-testid="cargo" data-cue="hold">{cargo}/{stats.cargoCapacity}</dd>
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
  dd {
    transform-origin: left center;
  }
  .hit dd {
    animation: shake 0.4s ease-out;
  }
  .filled dd {
    animation: swell 0.45s var(--ease-out);
  }
  @keyframes shake {
    0%,
    100% {
      transform: translateX(0);
    }
    20% {
      transform: translateX(-3px);
    }
    40% {
      transform: translateX(3px);
    }
    60% {
      transform: translateX(-2px);
    }
    80% {
      transform: translateX(1px);
    }
  }
  @keyframes swell {
    40% {
      transform: scale(1.18);
    }
  }
</style>

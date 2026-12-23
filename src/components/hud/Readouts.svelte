<script lang="ts">
  import { fmt } from '../format';
  import { Tween } from 'svelte/motion';
  import { cubicOut } from 'svelte/easing';
  import { holdUsed, type Ship, type ShipStats } from '../../domain/ship/ship';
  import { RESOURCES, type Cargo, type ResourceId } from '../../domain/economy/resources';
  import { GAS_COLORS } from '../../render/palette';
  import { cssColor } from '../../core/color';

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

  /**
   * A hairline under a figure that changed, in the change's tone, fading over a few seconds: a
   * glance a moment late still catches what moved. `n` restarts it on every change.
   */
  type Trace = { n: number; color: string };
  let creditsTrace = $state<Trace>({ n: 0, color: 'var(--gold)' });
  let hullTrace = $state<Trace>({ n: 0, color: 'var(--bad)' });
  let holdTrace = $state<Trace>({ n: 0, color: 'var(--text)' });
  $effect(() => {
    const credits = ship.credits;
    if (lastCredits === null) shownCredits.set(credits, { duration: 0 });
    else if (credits !== lastCredits) {
      shownCredits.target = credits;
      creditsPulse = credits > lastCredits ? 'up' : 'down';
      const color = credits > lastCredits ? 'var(--gold)' : 'var(--bad)';
      creditsTrace = { n: creditsTrace.n + 1, color };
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
    if (lastHull !== null && hull < lastHull) {
      flash((on) => (hullHit = on), 800);
      hullTrace = { n: hullTrace.n + 1, color: 'var(--bad)' };
    }
    lastHull = hull;
  });

  const cargo = $derived(holdUsed(ship));

  // The hold swells as cargo lands in it (the motes arrive about half a second later).
  let holdFilled = $state(false);
  let lastCargo: number | null = null;
  let lastGas: Cargo = {};
  $effect(() => {
    const used = cargo;
    const gas = ship.cargo;
    if (lastCargo !== null && used > lastCargo) {
      const color = loadedColor(lastGas, gas);
      setTimeout(() => {
        flash((on) => (holdFilled = on), 500);
        holdTrace = { n: holdTrace.n + 1, color };
      }, 550);
    }
    lastCargo = used;
    lastGas = gas;
  });

  /** The colour of the gas most loaded between two holds; the text tone for modules. */
  function loadedColor(before: Cargo, after: Cargo): string {
    let best: ResourceId | null = null;
    let most = 0;
    for (const [id, qty = 0] of Object.entries(after) as [ResourceId, number][]) {
      const added = qty - (before[id] ?? 0);
      if (added > most) [best, most] = [id, added];
    }
    return best ? cssColor(GAS_COLORS[RESOURCES[best].colour]) : 'var(--text)';
  }
  const hullPct = $derived(Math.round((ship.hull / stats.maxHull) * 100));
</script>

{#snippet trace({ n, color }: Trace)}
  {#key n}
    {#if n > 0}<i class="trace" style:--tone={color} aria-hidden="true"></i>{/if}
  {/key}
{/snippet}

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
    {@render trace(creditsTrace)}
  </div>
  <div class:warn={hullPct < 50} class:down={hullHit} class:hit={hullHit}>
    <dt>Hull</dt>
    <dd data-testid="hull" data-cue="hull">{hullPct}%</dd>
    {@render trace(hullTrace)}
  </div>
  <div class:full={cargo >= stats.cargoCapacity} class:filled={holdFilled}>
    <dt>Hold</dt>
    <dd data-testid="cargo" data-cue="hold">{cargo}/{stats.cargoCapacity}</dd>
    {@render trace(holdTrace)}
  </div>
</dl>

<style>
  .readouts {
    display: flex;
    gap: var(--space-6);
    margin: 0;
  }
  .readouts > div {
    position: relative;
  }
  .trace {
    position: absolute;
    left: 0;
    right: 0;
    bottom: -4px;
    height: 1px;
    background: var(--tone);
    transform-origin: left center;
    animation: trace 2.8s ease-in forwards;
  }
  @keyframes trace {
    0% {
      opacity: 0.9;
    }
    100% {
      opacity: 0;
      transform: scaleX(0.4);
    }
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

<script lang="ts">
  import { Tween } from 'svelte/motion';
  import { cubicOut } from 'svelte/easing';
  import type { GameController } from '../app/gameController';
  import type { GameSnapshot } from '../app/snapshot';
  import { RESOURCES } from '../domain/economy/resources';
  import { cargoOf, holdUsed } from '../domain/ship/ship';
  import CareerPanel from './CareerPanel.svelte';

  let {
    snapshot,
    controller,
    onNewGalaxy,
    muted,
    onToggleMute,
    onOpenShip
  }: {
    snapshot: GameSnapshot;
    controller: GameController;
    onNewGalaxy: () => boolean;
    muted: boolean;
    onToggleMute: () => void;
    onOpenShip: () => void;
  } = $props();

  const pct = (value: number, max: number) => Math.round((value / max) * 100);
  let careerOpen = $state(false);

  // The shown credits roll toward the real figure; the test id carries the exact value.
  const shownCredits = new Tween(0, { duration: 650, easing: cubicOut });
  let creditsPulse = $state<'up' | 'down' | null>(null);
  let lastCredits: number | null = null;
  let pulseTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const credits = snapshot.ship.credits;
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
    const hull = snapshot.ship.hull;
    if (lastHull !== null && hull < lastHull) {
      hullHit = false;
      requestAnimationFrame(() => (hullHit = true));
      setTimeout(() => (hullHit = false), 800);
    }
    lastHull = hull;
  });

  const cargo = $derived(holdUsed(snapshot.ship));
  const cargoFull = $derived(cargo >= snapshot.stats.cargoCapacity);
  const hullPct = $derived(pct(snapshot.ship.hull, snapshot.stats.maxHull));
</script>

<header class="hud">
  <div class="bar">
    <h1>
      {#if snapshot.faction}
        <i class="realm" style:--realm={snapshot.faction.color} aria-hidden="true"></i>
      {/if}
      <span data-testid="system-name">{snapshot.system.name}</span>
      <span class="sr-only">Galaxy <span data-testid="seed">{snapshot.seed}</span></span>
      {#if snapshot.faction && snapshot.faction.standing.id !== 'neutral'}
        <span
          class="standing standing-{snapshot.faction.standing.id}"
          data-testid="standing"
          aria-label="{snapshot.faction.name}: {snapshot.faction.standing.name}"
        >
          {snapshot.faction.standing.name}
        </span>
      {:else if !snapshot.faction && snapshot.space.kind === 'independent'}
        <span class="standing standing-hostile" data-testid="space">Lawless</span>
      {/if}
    </h1>
    <nav class="menu" aria-label="Menu">
      <button aria-label="Ship and cargo" onclick={onOpenShip}>Ship</button>
      <button aria-label="Career" onclick={() => (careerOpen = true)}>Log</button>
      <button
        class="icon"
        aria-label={muted ? 'Unmute sound' : 'Mute sound'}
        aria-pressed={muted}
        onclick={onToggleMute}
      >
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <path d="M2 6h3l4-3v10l-4-3H2z" />
          {#if muted}
            <path d="M11 6l4 4M15 6l-4 4" />
          {:else}
            <path d="M11.5 5.5a3.5 3.5 0 0 1 0 5" />
          {/if}
        </svg>
      </button>
    </nav>
  </div>
  <dl class="readouts">
    <div class:up={creditsPulse === 'up'} class:down={creditsPulse === 'down'}>
      <dt>Credits</dt>
      <dd>
        <span class="sr-only" data-testid="credits">{snapshot.ship.credits}</span>
        <span aria-hidden="true">{Math.round(shownCredits.current).toLocaleString('en-US')}</span>
        {#if snapshot.income > 0}
          <small class="good" title="Dividends per jump">+{snapshot.income}</small>
        {/if}
        {#if snapshot.wages > 0}
          <small title="Crew wages per jump">−{snapshot.wages}</small>
        {/if}
      </dd>
    </div>
    <div class:warn={hullPct < 50} class:down={hullHit}>
      <dt>Hull</dt>
      <dd data-testid="hull">{hullPct}%</dd>
    </div>
    <div class:full={cargoFull}>
      <dt>Hold</dt>
      <dd data-testid="cargo">{cargo}/{snapshot.stats.cargoCapacity}</dd>
    </div>
  </dl>
  {#if snapshot.contracts.length > 0 || snapshot.bounties.length > 0}
    <div class="jobs">
      {#if snapshot.contracts.length > 0}
        <ul aria-label="Contracts">
          {#each snapshot.contracts as contract (contract.id)}
            {@const info = RESOURCES[contract.resource]}
            {@const aboard = cargoOf(snapshot.ship, contract.resource) >= contract.qty}
            <li class:here={contract.here} class:ready={aboard}>
              <span class="gas-dot gas-{info.colour}" aria-hidden="true"></span>
              <span class="what">{contract.qty} T{info.tier}</span>
              <span class="where">{contract.here ? 'Here' : contract.toName}</span>
              <span class="left" class:urgent={contract.jumpsLeft <= 1}>
                {contract.jumpsLeft}j
              </span>
            </li>
          {/each}
        </ul>
      {/if}
      {#if snapshot.bounties.length > 0}
        <ul aria-label="Bounties">
          {#each snapshot.bounties as bounty (bounty.id)}
            <li class="bounty" class:here={bounty.here}>
              <span class="mark" aria-hidden="true"></span>
              <span class="what">{bounty.target}</span>
              <span class="where">{bounty.here ? 'Here' : bounty.systemName}</span>
              <span class="left" class:urgent={bounty.jumpsLeft <= 1}>{bounty.jumpsLeft}j</span>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  {/if}
</header>

<nav class="actions" aria-label="Ship controls">
  {#if snapshot.view === 'system' && !snapshot.warping}
    {#if snapshot.site?.kind === 'outpost' && !snapshot.docked}
      {@const o = snapshot.site.outpost}
      {@const info = RESOURCES[o.resource]}
      <div class="outpost" aria-label="Your outpost">
        <div class="outpost-head">
          <span class="label">Outpost {o.level}{o.untapped ? ' · untapped' : ''}</span>
          <span>
            <span class="gas-dot gas-{info.colour}" aria-hidden="true"></span>
            {o.stored}/{o.storage} <small>+{o.output}/j</small>
          </span>
        </div>
        <div class="row">
          <button
            class="primary"
            disabled={o.stored === 0}
            onclick={() => controller.collectOutpost()}
          >
            Collect {o.stored}
          </button>
          {#if o.upgrade !== null}
            <button
              disabled={snapshot.ship.credits < o.upgrade}
              onclick={() => controller.upgradeOutpost()}
            >
              Upgrade · {o.upgrade.toLocaleString('en-US')}
            </button>
          {/if}
        </div>
      </div>
    {:else if snapshot.site?.kind === 'free' && !snapshot.docked}
      <button
        disabled={snapshot.ship.credits < snapshot.site.cost}
        onclick={() => controller.buildOutpost()}
      >
        Build outpost · {snapshot.site.cost.toLocaleString('en-US')}
      </button>
    {/if}
    {#if snapshot.blackHole}
      <button class="primary" onclick={() => controller.diveBlackHole()}>
        Dive
        <small>
          {snapshot.blackHole.twinName ?? 'Unknown'} · {snapshot.blackHole.distance.toLocaleString(
            'en-US'
          )} ly
        </small>
      </button>
    {/if}
    {#if snapshot.orbiting?.civilization && snapshot.faction && snapshot.faction.amnesty !== null && !snapshot.docked}
      <button
        class="danger"
        disabled={snapshot.ship.credits < snapshot.faction.amnesty}
        onclick={() => controller.payAmnesty()}
      >
        Pay amnesty · {snapshot.faction.amnesty.toLocaleString('en-US')}
      </button>
    {:else if (snapshot.orbiting?.civilization || snapshot.orbiting?.refinery) && !snapshot.docked}
      <button class="primary" onclick={() => controller.dock()}>
        Dock at {snapshot.orbiting.name}
      </button>
    {/if}
  {:else if snapshot.view === 'galaxy'}
    <button onclick={() => controller.showSystem()} disabled={snapshot.jumpingTo !== null}>
      Back to system
    </button>
  {/if}
</nav>

{#if careerOpen}
  <CareerPanel
    career={snapshot.career}
    seed={snapshot.seed}
    holdings={snapshot.holdings}
    factions={snapshot.factions}
    outposts={snapshot.outposts}
    income={snapshot.income}
    achievements={snapshot.achievements}
    onNewGalaxy={() => onNewGalaxy() && (careerOpen = false)}
    onClose={() => (careerOpen = false)}
  />
{/if}

<style>
  .hud {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    display: grid;
    gap: var(--space-3);
    padding: max(var(--space-4), env(safe-area-inset-top)) var(--space-4) var(--space-5);
    background: linear-gradient(#05070fe6 60%, #05070f00);
    pointer-events: none;
  }
  .bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }
  h1 {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
    margin: 0;
    font-size: 0.8rem;
    font-weight: 600;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    white-space: nowrap;
  }
  h1 > span:first-of-type {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .realm {
    flex: none;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--realm);
  }
  .standing {
    color: var(--muted);
    font-size: 0.68rem;
    font-weight: 500;
  }
  .standing-hostile,
  .standing-wary {
    color: var(--bad);
  }
  .standing-allied,
  .standing-honoured,
  .standing-friendly {
    color: var(--good);
  }
  .menu {
    display: flex;
    gap: var(--space-1);
    pointer-events: auto;
  }
  .menu button {
    min-height: 2.25rem;
    padding: 0 var(--space-3);
    border-color: transparent;
    color: var(--muted);
    font-size: 0.8rem;
  }
  .menu button:hover {
    color: var(--text);
  }
  .menu .icon {
    display: grid;
    place-items: center;
    width: 2.25rem;
    padding: 0;
  }
  .menu svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.3;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .readouts {
    display: flex;
    gap: var(--space-6);
    margin: 0;
  }
  .readouts dt {
    color: var(--faint);
    font-size: 0.62rem;
    font-weight: 500;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }
  .readouts dd {
    margin: 0;
    font-size: 1.05rem;
    transition: color 0.3s;
  }
  .readouts small {
    margin-left: var(--space-1);
    font-size: 0.7rem;
  }
  .readouts .good {
    color: var(--good);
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
  .jobs {
    display: grid;
    gap: var(--space-1);
  }
  .jobs ul {
    display: grid;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .jobs li {
    display: grid;
    grid-template-columns: 0.9rem auto 1fr auto;
    align-items: center;
    gap: var(--space-2);
    max-width: 20rem;
    color: var(--muted);
    font-size: 0.75rem;
  }
  .jobs .gas-dot {
    width: 6px;
    height: 6px;
    margin: 0;
  }
  .jobs .where {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .jobs .what {
    color: var(--text);
  }
  .jobs .ready .what,
  .jobs .here .where {
    color: var(--contract);
  }
  .jobs .bounty.here .where {
    color: var(--bad);
  }
  .jobs .mark {
    width: 6px;
    height: 6px;
    border: 1px solid var(--bad);
    border-radius: 50%;
  }
  .left {
    color: var(--faint);
  }
  .left.urgent {
    color: var(--bad);
  }

  .actions {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4) max(var(--space-5), env(safe-area-inset-bottom));
  }
  .actions > button {
    min-width: 12rem;
    background-color: var(--surface);
  }
  .actions > button.primary {
    background-color: var(--text);
  }
  .actions small {
    margin-left: var(--space-2);
    color: inherit;
    opacity: 0.6;
    font-weight: 400;
  }
  .outpost {
    display: grid;
    gap: var(--space-3);
    width: min(100%, 22rem);
    padding: var(--space-4);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
  }
  .outpost-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .outpost .row {
    display: flex;
    gap: var(--space-2);
  }
  .outpost .row button {
    flex: 1;
  }
</style>

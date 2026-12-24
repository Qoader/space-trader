<script lang="ts">
  import { untrack } from 'svelte';
  import { cssColor } from '../core/color';
  import type { GameController } from '../app/gameController';
  import type { GameSnapshot } from '../app/snapshot';
  import CareerPanel from './CareerPanel.svelte';
  import Readouts from './hud/Readouts.svelte';
  import Jobs from './hud/Jobs.svelte';
  import Controls from './hud/Controls.svelte';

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

  let careerOpen = $state(false);

  // Standing that moved leaves a fading hairline under the title once its diamonds land: the
  // faction's colour for a gain (which wins over a loss in the same moment), red for a loss.
  let favourTrace = $state({ n: 0, color: 'var(--good)' });
  let seenFx = untrack(() => snapshot.fx.at(-1)?.id ?? 0);
  $effect(() => {
    const fresh = snapshot.fx.filter((e) => e.id > seenFx);
    seenFx = Math.max(seenFx, snapshot.fx.at(-1)?.id ?? 0);
    const favours = fresh.filter((e) => e.kind === 'favour');
    const felt = favours.find((e) => e.up) ?? favours[0];
    if (!felt) return;
    const color = felt.up ? cssColor(felt.faction.color) : 'var(--bad)';
    setTimeout(() => (favourTrace = { n: untrack(() => favourTrace.n) + 1, color }), 700);
  });
</script>

<header class="hud">
  <div class="bar">
    <h1>
      {#if snapshot.faction}
        <i
          class="realm"
          style:--realm={snapshot.faction.color}
          data-cue="favour-{snapshot.faction.id}"
          aria-hidden="true"
        ></i>
      {/if}
      <span data-testid="system-name" data-cue="favour">{snapshot.system.name}</span>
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
      {#key favourTrace.n}
        {#if favourTrace.n > 0}
          <i class="trace" style:--tone={favourTrace.color} aria-hidden="true"></i>
        {/if}
      {/key}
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
  <Readouts
    ship={snapshot.ship}
    stats={snapshot.stats}
    income={snapshot.income}
    wages={snapshot.wages}
  />
  <Jobs
    contracts={snapshot.contracts}
    bounties={snapshot.bounties}
    marques={snapshot.marques}
    ship={snapshot.ship}
  />
</header>

<Controls {snapshot} {controller} />

{#if careerOpen}
  <CareerPanel
    career={snapshot.career}
    seed={snapshot.seed}
    holdings={snapshot.holdings}
    factions={snapshot.factions}
    outposts={snapshot.outposts}
    income={snapshot.income}
    achievements={snapshot.achievements}
    infamy={snapshot.infamy}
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
  h1 {
    position: relative;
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
  .standing.standing-hostile,
  .standing.standing-wary {
    color: var(--bad);
  }
  .standing.standing-allied,
  .standing.standing-honoured,
  .standing.standing-friendly {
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
</style>

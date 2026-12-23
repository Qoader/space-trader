<script lang="ts">
  import { fmt } from './format';
  import type { GameController } from '../app/gameController';
  import type { GameSnapshot } from '../app/snapshot';
  import type { ShipLook } from '../domain/ship/appearance';
  import Notices from './station/Notices.svelte';
  import MarketTab from './station/MarketTab.svelte';
  import ContractsTab from './station/ContractsTab.svelte';
  import CrewTab from './station/CrewTab.svelte';
  import EmbassyTab from './station/EmbassyTab.svelte';
  import InvestTab from './station/InvestTab.svelte';
  import ShipyardTab from './station/ShipyardTab.svelte';
  import AppearanceTab from './station/AppearanceTab.svelte';

  let {
    snapshot,
    controller,
    onOpenShip
  }: { snapshot: GameSnapshot; controller: GameController; onOpenShip: () => void } = $props();

  type Tab = 'market' | 'contracts' | 'crew' | 'embassy' | 'invest' | 'shipyard' | 'appearance';
  let tab = $state<Tab>('market');
  /** The look being tried on in the Appearance tab; null shows the ship as it is. */
  let draft = $state<ShipLook | null>(null);
  let dialog: HTMLDialogElement;

  const planet = $derived(snapshot.orbiting!);
  const market = $derived(snapshot.market!);
  /** A refinery only sells. */
  const buysGas = $derived(market.kind === 'settlement');
  const shipyard = $derived(snapshot.services?.shipyard ?? null);
  /** Who runs the station and its tech level, and whether it is a black market. */
  const subtitle = $derived(
    (market.kind === 'settlement'
      ? `${market.civilization.name} · T${market.civilization.techLevel}`
      : `${market.refinery.owner ? `${market.refinery.owner} refinery` : 'Refinery'} · T${market.refinery.techLevel}`) +
      (snapshot.space.kind === 'independent' && buysGas ? ' · Black market' : '')
  );
  /** The tabs this station has, with a count of what waits in each. */
  const tabs = $derived(
    [
      { id: 'market', label: 'Market', count: 0, shown: true },
      {
        id: 'contracts',
        label: 'Contracts',
        count: snapshot.offers.length + snapshot.bountyOffers.length,
        shown: buysGas
      },
      { id: 'crew', label: 'Crew', count: snapshot.recruits.length, shown: buysGas },
      { id: 'embassy', label: 'Embassy', count: 0, shown: snapshot.embassy !== null },
      { id: 'invest', label: 'Invest', count: 0, shown: snapshot.stake !== null },
      { id: 'shipyard', label: 'Shipyard', count: 0, shown: shipyard !== null },
      { id: 'appearance', label: 'Appearance', count: 0, shown: shipyard !== null }
    ].filter((t): t is { id: Tab; label: string; count: number; shown: true } => t.shown)
  );

  $effect(() => {
    if (!dialog.open) dialog.showModal();
  });
</script>

<dialog
  bind:this={dialog}
  class="station"
  aria-labelledby="station-title"
  oncancel={(e) => {
    e.preventDefault();
    controller.undock();
  }}
>
  <header>
    <div>
      <h2 id="station-title">{planet.name}</h2>
      <p>{subtitle}</p>
    </div>
    <div class="head-right">
      <span class="wallet" data-testid="station-credits" data-cue="credits">
        {fmt(snapshot.ship.credits)}
      </span>
      <button onclick={() => controller.undock()}>Undock</button>
    </div>
  </header>

  <div class="tabs" role="tablist">
    {#each tabs as t (t.id)}
      <button role="tab" aria-selected={tab === t.id} onclick={() => (tab = t.id)}>
        {t.label}
        {#if t.count > 0}<span class="count">{t.count}</span>{/if}
      </button>
    {/each}
  </div>

  <Notices {snapshot} {controller} {buysGas} />

  {#if tab === 'market'}
    <MarketTab {snapshot} {controller} {buysGas} />
  {:else if tab === 'contracts'}
    <ContractsTab {snapshot} {controller} />
  {:else if tab === 'crew'}
    <CrewTab {snapshot} {controller} />
  {:else if tab === 'embassy' && snapshot.embassy}
    <EmbassyTab embassy={snapshot.embassy} credits={snapshot.ship.credits} {controller} />
  {:else if tab === 'invest' && snapshot.stake}
    <InvestTab stake={snapshot.stake} credits={snapshot.ship.credits} {controller} />
  {:else if tab === 'shipyard' && shipyard}
    <ShipyardTab {shipyard} ship={snapshot.ship} stats={snapshot.stats} {controller} {onOpenShip} />
  {:else if tab === 'appearance' && shipyard}
    <AppearanceTab ship={snapshot.ship} built={shipyard.hulls} {controller} bind:draft />
  {/if}

  {#if snapshot.message}
    <p class="message" role="alert">{snapshot.message}</p>
  {/if}
</dialog>

<style>
  .head-right {
    display: flex;
    align-items: center;
    gap: var(--space-4);
  }
  .wallet {
    color: var(--muted);
    font-size: 0.85rem;
  }
  .tabs {
    display: flex;
    gap: var(--space-5);
    margin: 0 calc(-1 * var(--space-5)) var(--space-5);
    padding: 0 var(--space-5);
    overflow-x: auto;
    overflow-y: hidden;
    overscroll-behavior: contain;
    touch-action: pan-x;
    border-bottom: 1px solid var(--line);
    scrollbar-width: none;
  }
  .tabs button {
    flex: none;
    min-height: 2.5rem;
    margin-bottom: -1px;
    padding: 0;
    border: 0;
    border-bottom: 1px solid transparent;
    border-radius: 0;
    color: var(--muted);
    background: none;
  }
  .tabs button:hover {
    color: var(--text);
    background: none;
  }
  .tabs button[aria-selected='true'] {
    border-bottom-color: var(--text);
    color: var(--text);
  }
  .count {
    margin-left: var(--space-1);
    color: var(--contract);
    font-size: 0.75rem;
  }
  .message {
    position: sticky;
    bottom: 0;
    margin: var(--space-5) 0 0;
    padding: var(--space-3) 0;
    border-top: 1px solid var(--line);
    color: var(--bad);
    background: #0a0d16;
    font-size: 0.85rem;
  }

  /* Parts several tabs share. */
  .station :global(.rows) {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .station :global(.rows li) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-3) 0;
    border-bottom: 1px solid var(--line);
  }
  .station :global(.rows li:last-child) {
    border-bottom: 0;
  }
  .station :global(.rows button) {
    flex: none;
    min-height: 2.25rem;
    padding: 0 var(--space-3);
  }
  .station :global(.stack) {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .station :global(.stack small) {
    font-size: 0.75rem;
  }
  .station :global(.wide) {
    width: 100%;
  }
  .station :global(.figures) {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: var(--space-3);
    margin: 0 0 var(--space-5);
  }
  .station :global(.figures dt) {
    color: var(--faint);
    font-size: 0.62rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }
  .station :global(.figures dd) {
    margin: 0;
  }
  .station :global(.meter) {
    height: 1px;
    margin: var(--space-3) 0;
    background: var(--line-strong);
  }
  .station :global(.meter > span) {
    display: block;
    height: 100%;
    background: var(--text);
  }
</style>

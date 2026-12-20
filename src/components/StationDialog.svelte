<script lang="ts">
  import type { GameController } from '../game/gameController';
  import type { GameSnapshot } from '../game/snapshot';
  import { GAS_COLOURS, RESOURCES } from '../game/resources';
  import { UPGRADE_IDS, UPGRADES, cargoOf } from '../game/ship';
  import { FUEL_PRICE, repairCost, upgradeCost } from '../game/shipyard';

  let { snapshot, controller }: { snapshot: GameSnapshot; controller: GameController } = $props();
  let tab = $state<'market' | 'shipyard'>('market');
  let qty = $state(1);
  const QUANTITIES = [1, 5, 10];
  let dialog: HTMLDialogElement;

  const planet = $derived(snapshot.orbiting!);
  const civ = $derived(planet.civilization!);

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
      <p>{civ.name} · tech {civ.techLevel}</p>
      <ul class="economy" aria-label="System gas economy">
        {#each GAS_COLOURS as colour (colour)}
          <li data-testid="demand-{colour}">
            {RESOURCES[`${colour}1`].icon}
            {snapshot.system.economy.demand[colour]}
            · {snapshot.system.economy.basePrice[colour]} cr/T1
          </li>
        {/each}
      </ul>
    </div>
    <button onclick={() => controller.undock()}>Undock</button>
  </header>

  <div class="tabs" role="tablist">
    <button role="tab" aria-selected={tab === 'market'} onclick={() => (tab = 'market')}>
      Market
    </button>
    <button role="tab" aria-selected={tab === 'shipyard'} onclick={() => (tab = 'shipyard')}>
      Shipyard
    </button>
  </div>

  <p class="wallet">
    Credits <strong data-testid="station-credits">{snapshot.ship.credits}</strong>
  </p>

  {#if tab === 'market'}
    <div class="quantity" role="group" aria-label="Trade quantity">
      {#each QUANTITIES as q (q)}
        <button aria-pressed={qty === q} onclick={() => (qty = q)}>×{q}</button>
      {/each}
    </div>
    <table class="market">
      <thead>
        <tr><th>Good</th><th>Stock</th><th>Buy</th><th>Sell</th><th>Held</th><th></th></tr>
      </thead>
      <tbody>
        {#each snapshot.quotes as quote (quote.resource)}
          {@const info = RESOURCES[quote.resource]}
          {@const held = cargoOf(snapshot.ship, quote.resource)}
          {@const paid = snapshot.ship.paid[quote.resource]}
          {@const uncontained = info.tier > snapshot.stats.maxGasTier}
          <tr data-testid="market-{quote.resource}">
            <td>{info.icon} {info.name}</td>
            <td data-testid="stock-{quote.resource}">{quote.stock}</td>
            <td>
              {quote.buy ?? '—'}
              {#if qty > 1 && quote.buy !== null}
                <small>{quote.buy * qty}</small>
              {/if}
            </td>
            <td>
              {quote.sell}
              {#if qty > 1}
                <small>{quote.sell * qty}</small>
              {/if}
            </td>
            <td>
              <span data-testid="held-{quote.resource}">{held}</span>
              {#if paid !== undefined}
                <small data-testid="paid-{quote.resource}" title="Average price paid">
                  @{Math.round(paid)}
                </small>
              {/if}
            </td>
            <td class="actions">
              <button
                aria-label="Buy {qty} {info.name}"
                disabled={quote.stock < qty || uncontained}
                title={uncontained ? `Needs gas containment level ${info.tier - 1}` : undefined}
                onclick={() => controller.buy(quote.resource, qty)}
              >
                +
              </button>
              <button
                aria-label="Sell {qty} {info.name}"
                disabled={held < qty}
                onclick={() => controller.sell(quote.resource, qty)}
              >
                −
              </button>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if snapshot.quotes.length === 0}
      <p class="market-note">Nothing for sale here.</p>
    {/if}
    <p class="market-note">
      Each tier costs ten times the one below and needs a gas containment upgrade. Sold gas is
      consumed.
      {#if qty > 1}Small figures: total for {qty} units.{/if}
    </p>
  {:else}
    <ul class="services">
      <li>
        <span>Refuel ({FUEL_PRICE}/unit)</span>
        <button onclick={() => controller.refuel()}>Refuel</button>
      </li>
      {#if civ.hasShipyard}
        <li>
          <span>Repair hull ({repairCost(snapshot.ship)} cr)</span>
          <button onclick={() => controller.repair()}>Repair</button>
        </li>
        {#each UPGRADE_IDS as id (id)}
          {@const cost = upgradeCost(snapshot.ship, id)}
          <li>
            <span>
              {UPGRADES[id].name}
              <small>{UPGRADES[id].describe(snapshot.ship.upgrades[id])}</small>
            </span>
            <button disabled={cost === null} onclick={() => controller.upgrade(id)}>
              {cost === null ? 'Max' : `Upgrade ${UPGRADES[id].name} (${cost} cr)`}
            </button>
          </li>
        {/each}
      {:else}
        <li>This civilization has no shipyard.</li>
      {/if}
    </ul>
  {/if}

  {#if snapshot.message}
    <p class="station-message" role="alert">{snapshot.message}</p>
  {/if}
</dialog>

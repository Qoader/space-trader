<script lang="ts">
  import type { GameController } from '../app/gameController';
  import type { GameSnapshot } from '../app/snapshot';
  import { GAS_COLOURS, RESOURCES } from '../domain/economy/resources';
  import { cargoOf } from '../domain/ship/ship';
  import {
    HULL_IDS,
    HULLS,
    PAINT_IDS,
    PAINTS,
    refitCost,
    type ShipLook
  } from '../domain/ship/appearance';
  import { cssColor } from '../core/color';
  import ShipPreview from './ShipPreview.svelte';

  let { snapshot, controller }: { snapshot: GameSnapshot; controller: GameController } = $props();
  let tab = $state<'market' | 'shipyard' | 'appearance'>('market');
  /** The look being tried on in the Appearance tab; null shows the ship as it is. */
  let draft = $state<ShipLook | null>(null);
  let qty = $state(1);
  const QUANTITIES = [1, 5, 10];
  let dialog: HTMLDialogElement;

  const planet = $derived(snapshot.orbiting!);
  const civ = $derived(planet.civilization!);
  const services = $derived(snapshot.services!);
  const look = $derived(draft ?? snapshot.ship.look);
  const cost = $derived(refitCost(snapshot.ship.look, look));
  /** The fitted hull and those this shipyard builds. */
  const hulls = $derived(
    HULL_IDS.filter(
      (id) => id === snapshot.ship.look.hull || services.shipyard?.hulls.some((h) => h.id === id)
    )
  );
  const SLOTS = [
    { key: 'paint', label: 'Hull paint' },
    { key: 'accent', label: 'Accent' }
  ] as const;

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
    <button role="tab" aria-selected={tab === 'appearance'} onclick={() => (tab = 'appearance')}>
      Appearance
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
  {:else if tab === 'appearance'}
    {#if services.shipyard}
      <div class="refit">
        <div class="refit-preview">
          <ShipPreview {look} size={128} thrust label="Preview: {HULLS[look.hull].name} hull" />
        </div>
        <fieldset>
          <legend>Hull</legend>
          <div class="hulls">
            {#each hulls as id (id)}
              {@const fitted = id === snapshot.ship.look.hull}
              <button
                class="hull"
                aria-pressed={look.hull === id}
                aria-label="{HULLS[id].name} hull"
                title={HULLS[id].description}
                onclick={() => (draft = { ...look, hull: id })}
              >
                <ShipPreview look={{ ...look, hull: id }} size={44} />
                <span>{HULLS[id].name}</span>
                <small>{fitted ? 'Fitted' : `${HULLS[id].price} cr`}</small>
              </button>
            {/each}
          </div>
          <p class="market-note">
            Each shipyard builds only some hulls: look for others elsewhere.
          </p>
        </fieldset>
        {#each SLOTS as slot (slot.key)}
          <fieldset>
            <legend>{slot.label}</legend>
            <div class="swatches">
              {#each PAINT_IDS as id (id)}
                <button
                  class="swatch"
                  style:--swatch={cssColor(PAINTS[id].color)}
                  aria-pressed={look[slot.key] === id}
                  aria-label="{slot.label} {PAINTS[id].name}"
                  title={PAINTS[id].name}
                  onclick={() => (draft = { ...look, [slot.key]: id })}
                ></button>
              {/each}
            </div>
          </fieldset>
        {/each}
        <p class="market-note">
          New colours {services.shipyard.repaintPrice} cr, whichever change. A new hull costs its price.
        </p>
        <div class="refit-actions">
          <button disabled={cost === 0} onclick={() => (draft = null)}>Reset</button>
          <button
            class="primary"
            disabled={cost === 0 || cost > snapshot.ship.credits}
            onclick={() => controller.refit(look)}
          >
            {cost === 0 ? 'No changes' : `Apply refit (${cost} cr)`}
          </button>
        </div>
      </div>
    {:else}
      <p class="market-note">This civilization has no shipyard.</p>
    {/if}
  {:else}
    <ul class="services">
      <li>
        <span>Refuel ({services.fuelPrice}/unit)</span>
        <button onclick={() => controller.refuel()}>Refuel</button>
      </li>
      {#if services.shipyard}
        <li>
          <span>Repair hull ({services.shipyard.repairCost} cr)</span>
          <button onclick={() => controller.repair()}>Repair</button>
        </li>
        {#each services.shipyard.upgrades as offer (offer.id)}
          <li>
            <span>
              {offer.name}
              <small>{offer.description}</small>
            </span>
            <button disabled={offer.cost === null} onclick={() => controller.upgrade(offer.id)}>
              {offer.cost === null ? 'Max' : `Upgrade ${offer.name} (${offer.cost} cr)`}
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

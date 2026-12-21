<script lang="ts">
  import type { GameController } from '../app/gameController';
  import type { GameSnapshot } from '../app/snapshot';
  import { RESOURCES } from '../domain/economy/resources';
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
  const market = $derived(snapshot.market!);
  /** Who runs the station, and its tech level. */
  const subtitle = $derived(
    market.kind === 'settlement'
      ? `${market.civilization.name} · tech ${market.civilization.techLevel}`
      : `${market.refinery.owner ? `${market.refinery.owner} refinery` : 'Independent refinery'} · tech ${market.refinery.techLevel}`
  );
  /** A refinery only sells. */
  const buysGas = $derived(market.kind === 'settlement');
  const shipyard = $derived(snapshot.services?.shipyard ?? null);
  const fittedBySlot = $derived(
    Object.fromEntries((shipyard?.fitted ?? []).map((part) => [part.slot, part]))
  );
  const look = $derived(draft ?? snapshot.ship.look);
  const cost = $derived(refitCost(snapshot.ship.look, look));
  /** The fitted hull and those this shipyard builds. */
  const hulls = $derived(
    HULL_IDS.filter(
      (id) => id === snapshot.ship.look.hull || shipyard?.hulls.some((h) => h.id === id)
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
      <p>{subtitle}</p>
    </div>
    <button onclick={() => controller.undock()}>Undock</button>
  </header>

  <div class="tabs" role="tablist">
    <button role="tab" aria-selected={tab === 'market'} onclick={() => (tab = 'market')}>
      Market
    </button>
    {#if shipyard}
      <button role="tab" aria-selected={tab === 'shipyard'} onclick={() => (tab = 'shipyard')}>
        Shipyard
      </button>
      <button role="tab" aria-selected={tab === 'appearance'} onclick={() => (tab = 'appearance')}>
        Appearance
      </button>
    {/if}
  </div>

  <p class="wallet">
    Credits <strong data-testid="station-credits">{snapshot.ship.credits}</strong>
    {#if buysGas && snapshot.career.saleBonus > 0}
      <span class="bonus-chip" title="Your rank raises what sales pay">
        ★ {snapshot.career.rank.title} +{Math.round(snapshot.career.saleBonus * 100)}% on sales
      </span>
    {/if}
  </p>

  {#if tab === 'market'}
    <div class="quantity" role="group" aria-label="Trade quantity">
      {#each QUANTITIES as q (q)}
        <button aria-pressed={qty === q} onclick={() => (qty = q)}>×{q}</button>
      {/each}
    </div>
    <table class="market">
      <thead>
        <tr>
          <th>Good</th>
          <th>Stock</th>
          <th>Buy</th>
          {#if buysGas}<th>Sell</th>{/if}
          <th>Held</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        {#each snapshot.quotes as quote (quote.resource)}
          {@const info = RESOURCES[quote.resource]}
          {@const held = cargoOf(snapshot.ship, quote.resource)}
          {@const paid = snapshot.ship.paid[quote.resource]}
          {@const uncontained = info.tier > snapshot.stats.maxGasTier}
          {@const margin = paid !== undefined && quote.sell !== null ? quote.sell - paid : null}
          <tr
            data-testid="market-{quote.resource}"
            class:profitable={margin !== null && margin > 0}
            class:losing={margin !== null && margin < 0}
          >
            <td><span class="gas-dot gas-{info.colour}" aria-hidden="true"></span>{info.name}</td>
            <td data-testid="stock-{quote.resource}">{quote.stock}</td>
            <td>
              {quote.buy ?? '—'}
              {#if qty > 1 && quote.buy !== null}
                <small>{quote.buy * qty}</small>
              {/if}
            </td>
            {#if quote.sell !== null}
              <td>
                {quote.sell}
                {#if qty > 1}
                  <small>{quote.sell * qty}</small>
                {/if}
              </td>
            {/if}
            <td>
              <span data-testid="held-{quote.resource}">{held}</span>
              {#if paid !== undefined}
                <small data-testid="paid-{quote.resource}" title="Average price paid">
                  @{Math.round(paid)}
                </small>
              {/if}
              {#if margin !== null}
                <small class="margin" title="Profit per unit if sold here">
                  {margin >= 0 ? '+' : '−'}{Math.abs(Math.round(margin))}/u
                </small>
              {/if}
            </td>
            <td class="actions">
              <button
                aria-label="Buy {qty} {info.name}"
                disabled={quote.stock < qty || uncontained}
                onclick={() => controller.buy(quote.resource, qty)}
              >
                +
              </button>
              {#if quote.sell !== null}
                <button
                  aria-label="Sell {qty} {info.name}"
                  disabled={held < qty}
                  onclick={() => controller.sell(quote.resource, qty)}
                >
                  −
                </button>
              {/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if snapshot.quotes.length === 0}
      <p class="market-note">Nothing for sale here.</p>
    {/if}
  {:else if shipyard && tab === 'appearance'}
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
              onclick={() => (draft = { ...look, hull: id })}
            >
              <ShipPreview look={{ ...look, hull: id }} size={44} />
              <span>{HULLS[id].name}</span>
              <small>{fitted ? 'Fitted' : `${HULLS[id].price} cr`}</small>
            </button>
          {/each}
        </div>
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
  {:else if shipyard}
    <ul class="services">
      <li>
        <span>Repair hull ({shipyard.repairCost} cr)</span>
        <button onclick={() => controller.repair()}>Repair</button>
      </li>
    </ul>
    <h3 class="services-heading">Parts for sale</h3>
    {#if shipyard.parts.length === 0}
      <p class="services-empty">No parts for sale.</p>
    {:else}
      <ul class="services">
        {#each shipyard.parts as offer (offer.slot)}
          <li>
            <span>
              {offer.name}
              <small>
                {fittedBySlot[offer.slot]?.slotName} · grade {offer.grade}{offer.improves
                  ? ''
                  : ' · fitted part is as good'}
              </small>
            </span>
            <button disabled={!offer.improves} onclick={() => controller.buyPart(offer.slot)}>
              Buy {offer.name} ({offer.price} cr)
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    <h3 class="services-heading">Fitted</h3>
    <ul class="services" data-testid="fitted-parts">
      {#each shipyard.fitted as part (part.slot)}
        <li data-testid="fitted-{part.slot}">
          <span>
            {part.name}
            <small>{part.slotName} · grade {part.grade}</small>
          </span>
        </li>
      {/each}
    </ul>
  {/if}

  {#if snapshot.message}
    <p class="station-message" role="alert">{snapshot.message}</p>
  {/if}
</dialog>

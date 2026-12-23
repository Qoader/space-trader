<script lang="ts">
  import type { GameController } from '../../app/gameController';
  import type { GameSnapshot } from '../../app/snapshot';
  import { RESOURCES } from '../../domain/economy/resources';
  import { cargoOf, holdUsed } from '../../domain/ship/ship';

  /** The market: what it sells and buys, and how much one tap trades. */
  let {
    snapshot,
    controller,
    buysGas
  }: { snapshot: GameSnapshot; controller: GameController; buysGas: boolean } = $props();

  /** Units per trade; 'max' buys all that stock, credits and hold allow, and sells all held. */
  let qty = $state<number | 'max'>(1);
  const QUANTITIES = [1, 5, 10, 'max'] as const;
  const freeSpace = $derived(snapshot.stats.cargoCapacity - holdUsed(snapshot.ship));
  const buyQty = (stock: number, price: number | null) =>
    qty !== 'max'
      ? qty
      : price === null
        ? 0
        : Math.max(0, Math.min(stock, freeSpace, Math.floor(snapshot.ship.credits / price)));
  const sellQty = (held: number) => (qty === 'max' ? held : qty);
</script>

<div class="segmented" role="group" aria-label="Trade quantity">
  {#each QUANTITIES as q (q)}
    <button aria-pressed={qty === q} onclick={() => (qty = q)}>
      {q === 'max' ? 'Max' : `×${q}`}
    </button>
  {/each}
</div>
{#if snapshot.quotes.length === 0}
  <p class="empty">Nothing for sale.</p>
{:else}
  <table class="market">
    <thead>
      <tr>
        <th>Gas</th>
        <th>Stock</th>
        <th>Buy</th>
        {#if buysGas}<th>Sell</th>{/if}
        <th>Held</th>
        <th><span class="sr-only">Trade</span></th>
      </tr>
    </thead>
    <tbody>
      {#each snapshot.quotes as quote (quote.resource)}
        {@const info = RESOURCES[quote.resource]}
        {@const held = cargoOf(snapshot.ship, quote.resource)}
        {@const paid = snapshot.ship.paid[quote.resource]}
        {@const uncontained = info.tier > snapshot.stats.maxGasTier}
        {@const toBuy = buyQty(quote.stock, quote.buy)}
        {@const toSell = sellQty(held)}
        {@const best = snapshot.bestKnown[quote.resource]}
        {@const margin = paid !== undefined && quote.sell !== null ? quote.sell - paid : null}
        <tr data-testid="market-{quote.resource}">
          <td class="name">
            <span class="gas-dot gas-{info.colour}" aria-hidden="true"></span>{info.name}
          </td>
          <td data-testid="stock-{quote.resource}">{quote.stock}</td>
          <td>{quote.buy ?? '—'}</td>
          {#if quote.sell !== null}
            <td>
              {quote.sell}
              {#if margin !== null}
                <small class:good={margin > 0} class:bad={margin < 0}>
                  {margin >= 0 ? '+' : '−'}{Math.abs(Math.round(margin))}
                </small>
              {/if}
            </td>
          {/if}
          <td>
            <span data-testid="held-{quote.resource}" data-cue="hold-{quote.resource}">{held}</span>
            {#if paid !== undefined}
              <small data-testid="paid-{quote.resource}">@{Math.round(paid)}</small>
            {/if}
          </td>
          <td class="trade">
            <button
              aria-label="Buy {toBuy} {info.name}"
              disabled={toBuy < 1 || quote.stock < toBuy || uncontained}
              onclick={() => controller.buy(quote.resource, toBuy)}
            >
              +
            </button>
            {#if quote.sell !== null}
              <button
                aria-label="Sell {toSell} {info.name}"
                disabled={toSell < 1 || held < toSell}
                onclick={() => controller.sell(quote.resource, toSell)}
              >
                −
              </button>
            {/if}
          </td>
        </tr>
        {#if best && quote.sell !== null && best.sell > quote.sell}
          <tr class="aside">
            <td colspan="6">{best.sell} at {best.systemName}</td>
          </tr>
        {/if}
      {/each}
    </tbody>
  </table>
{/if}

<style>
  .segmented {
    display: inline-flex;
    margin-bottom: var(--space-4);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
  }
  .segmented button {
    min-width: 3.25rem;
    min-height: 2.25rem;
    border: 0;
    border-right: 1px solid var(--line-strong);
    border-radius: 0;
    color: var(--muted);
    font-size: 0.8rem;
  }
  .segmented button:last-child {
    border-right: 0;
  }
  .segmented button[aria-pressed='true'] {
    color: var(--bg);
    background: var(--text);
  }
  .market {
    width: 100%;
    border-collapse: collapse;
  }
  .market th {
    padding: 0 var(--space-3) var(--space-2) 0;
    border-bottom: 1px solid var(--line);
    color: var(--faint);
    font-size: 0.62rem;
    font-weight: 500;
    letter-spacing: 0.1em;
    text-align: left;
    text-transform: uppercase;
  }
  .market td {
    padding: var(--space-3) var(--space-3) var(--space-3) 0;
    border-bottom: 1px solid var(--line);
    white-space: nowrap;
  }
  .market small {
    font-size: 0.72rem;
  }
  .market .name {
    width: 100%;
  }
  .market .trade {
    padding-right: 0;
    text-align: right;
  }
  .market .trade button {
    width: 2.75rem;
    padding: 0;
    font-size: 1.1rem;
  }
  .market tr:has(+ .aside) td {
    border-bottom: 0;
  }
  .market .aside td {
    padding-top: 0;
    color: var(--faint);
    font-size: 0.72rem;
  }
</style>

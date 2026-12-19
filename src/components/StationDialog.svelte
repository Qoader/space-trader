<script lang="ts">
  import type { GameController, GameSnapshot } from '../game/gameController';
  import { RESOURCES } from '../game/resources';
  import { UPGRADE_IDS, UPGRADES, upgradeCost, FUEL_PRICE, cargoOf } from '../game/ship';
  import { repairCost } from '../game/trading';

  let { snapshot, controller }: { snapshot: GameSnapshot; controller: GameController } = $props();
  let tab = $state<'market' | 'shipyard'>('market');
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
      <p>{civ.name} · {civ.economy} · tech {civ.techLevel}</p>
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
    <table class="market">
      <thead><tr><th>Good</th><th>Buy</th><th>Sell</th><th>Held</th><th></th></tr></thead>
      <tbody>
        {#each snapshot.quotes as quote (quote.resource)}
          {@const info = RESOURCES[quote.resource]}
          <tr data-testid="market-{quote.resource}">
            <td>{info.icon} {info.name}</td>
            <td>{quote.buy}</td>
            <td>{quote.sell}</td>
            <td data-testid="held-{quote.resource}">{cargoOf(snapshot.ship, quote.resource)}</td>
            <td class="actions">
              <button
                aria-label="Buy 1 {info.name}"
                onclick={() => controller.buy(quote.resource, 1)}
              >
                +
              </button>
              <button
                aria-label="Sell 1 {info.name}"
                disabled={cargoOf(snapshot.ship, quote.resource) === 0}
                onclick={() => controller.sell(quote.resource, 1)}
              >
                −
              </button>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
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

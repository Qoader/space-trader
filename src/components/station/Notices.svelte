<script lang="ts">
  import type { GameController } from '../../app/gameController';
  import type { GameSnapshot } from '../../app/snapshot';
  import { RESOURCES } from '../../domain/economy/resources';
  import { cargoOf } from '../../domain/ship/ship';

  /** What needs doing here, whatever the tab: a repair, deliveries, gas still to load. */
  let {
    snapshot,
    controller,
    buysGas
  }: { snapshot: GameSnapshot; controller: GameController; buysGas: boolean } = $props();

  const shipyard = $derived(snapshot.services?.shipyard ?? null);
  const repair = $derived(shipyard && shipyard.repairCost > 0 ? shipyard : null);
  const deliverable = $derived(snapshot.contracts.filter((c) => c.deliverable));
  /** Contracts for this system whose gas is not all aboard yet. */
  const short = $derived(buysGas ? snapshot.contracts.filter((c) => c.here && !c.deliverable) : []);
  const fmt = (n: number) => n.toLocaleString('en-US');
  const credits = $derived(snapshot.ship.credits);
</script>

{#if repair || deliverable.length > 0 || short.length > 0}
  <ul class="notices">
    {#if repair}
      <li>
        <span>Hull {Math.round((snapshot.ship.hull / snapshot.stats.maxHull) * 100)}%</span>
        <button
          disabled={credits < repair.repairPrice}
          onclick={() => controller.repair()}
          aria-label="Repair hull"
        >
          Repair · {fmt(Math.min(repair.repairCost, credits - (credits % repair.repairPrice)))}
        </button>
      </li>
    {/if}
    {#each deliverable as contract (contract.id)}
      {@const info = RESOURCES[contract.resource]}
      <li>
        <span>
          <span class="gas-dot gas-{info.colour}" aria-hidden="true"></span>
          {contract.qty}
          {info.name} <small>{contract.fromName}</small>
        </span>
        <button class="primary" onclick={() => controller.deliverContract(contract.id)}>
          Deliver · {fmt(contract.reward)}
        </button>
      </li>
    {/each}
    {#each short as contract (contract.id)}
      {@const info = RESOURCES[contract.resource]}
      <li>
        <span>
          <span class="gas-dot gas-{info.colour}" aria-hidden="true"></span>
          {contract.qty}
          {info.name}
        </span>
        <small>{cargoOf(snapshot.ship, contract.resource)}/{contract.qty} aboard</small>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .notices {
    display: grid;
    margin: 0 0 var(--space-5);
    padding: 0;
    list-style: none;
    border: 1px solid var(--line);
    border-radius: var(--radius);
  }
  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--line);
  }
  li:last-child {
    border-bottom: 0;
  }
  button {
    flex: none;
    min-height: 2.25rem;
    padding: 0 var(--space-3);
  }
</style>

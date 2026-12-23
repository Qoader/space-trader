<script lang="ts">
  import type { GameController } from '../../app/gameController';
  import type { StationServices } from '../../domain/ship/shipyard';
  import { holdUsed, type Ship, type ShipStats } from '../../domain/ship/ship';
  import { moduleName, MODULE_BULK } from '../../domain/ship/modules';
  import ModuleIcon from '../ModuleIcon.svelte';

  /** The shipyard: modules for sale, spares it buys back, and what is fitted. */
  let {
    shipyard,
    ship,
    stats,
    controller,
    onOpenShip
  }: {
    shipyard: NonNullable<StationServices['shipyard']>;
    ship: Ship;
    stats: ShipStats;
    controller: GameController;
    onOpenShip: () => void;
  } = $props();

  const freeSpace = $derived(stats.cargoCapacity - holdUsed(ship));
  const fmt = (n: number) => n.toLocaleString('en-US');
</script>

<button class="wide" onclick={onOpenShip}>Manage ship</button>
<h3>For sale</h3>
{#if shipyard.modules.length === 0}
  <p class="empty">None.</p>
{:else}
  <ul class="rows modules">
    {#each shipyard.modules as item, index (item.name)}
      <li>
        <ModuleIcon type={item.module.type} grade={item.module.grade} size={40} still />
        <span class="stack">
          <span>
            {item.name}{#if item.owned > 0}<small> ×{item.owned}</small>{/if}
          </span>
          <small>{item.slotKind} · {item.facts.join(' · ')}</small>
          {#each item.changes as c (c)}<small class="good">{c}</small>{/each}
        </span>
        <span class="buy">
          <span class="gold">{fmt(item.price)}</span>
          <span class="pair">
            <button
              class="primary"
              disabled={item.fitSlot === null || item.price > ship.credits}
              aria-label="Buy and fit {item.name} ({item.price} cr)"
              onclick={() => controller.buyModule(index, true)}
            >
              Fit
            </button>
            <button
              disabled={item.price > ship.credits || freeSpace < MODULE_BULK}
              aria-label="Buy {item.name} to hold ({item.price} cr)"
              onclick={() => controller.buyModule(index, false)}
            >
              Hold
            </button>
          </span>
        </span>
      </li>
    {/each}
  </ul>
{/if}
{#if ship.stored.length > 0}
  <h3>Sell</h3>
  <ul class="rows">
    {#each ship.stored as module, index (`${index}:${module.type}${module.grade}`)}
      <li>
        <span class="with-icon">
          <ModuleIcon type={module.type} grade={module.grade} size={28} still />
          {moduleName(module)}
        </span>
        <button onclick={() => controller.sellModule(index)}>
          Sell · {fmt(shipyard.resale[index] ?? 0)}
        </button>
      </li>
    {/each}
  </ul>
{/if}
<h3>Fitted</h3>
<ul class="fitted" data-testid="fitted-parts">
  {#each Object.entries(ship.fitted) as [slot, module] (slot)}
    {#if module}
      <li data-testid="fitted-{slot}" title={moduleName(module)}>
        <ModuleIcon type={module.type} grade={module.grade} size={30} still />
        <span class="sr-only">{moduleName(module)}</span>
      </li>
    {/if}
  {/each}
</ul>

<style>
  .rows.modules li {
    align-items: flex-start;
  }
  .modules .stack {
    flex: 1;
  }
  .modules .buy {
    display: grid;
    justify-items: end;
    gap: var(--space-2);
  }
  .pair {
    display: flex;
    gap: var(--space-1);
  }
  .modules .pair button {
    min-width: 3.5rem;
    min-height: 2.25rem;
    padding: 0 var(--space-3);
  }
  .with-icon {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }
  .fitted {
    display: grid;
    grid-template-columns: repeat(auto-fill, 2.25rem);
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }
</style>

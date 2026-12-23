<script lang="ts">
  import type { GameController } from '../../app/gameController';
  import { RESOURCES, type ResourceId } from '../../domain/economy/resources';
  import { MODULE_BULK, MODULES, moduleName, SLOT_KIND_NAMES } from '../../domain/ship/modules';
  import type { Ship } from '../../domain/ship/ship';
  import ModuleIcon from '../ModuleIcon.svelte';

  /** What the hold carries: gas, and spare modules to sell (at a shipyard) or jettison. */
  let {
    ship,
    resale,
    controller
  }: {
    ship: Ship;
    /** What the shipyard docked at pays for each spare; null away from one. */
    resale: number[] | null;
    controller: GameController;
  } = $props();

  const gas = $derived(
    (Object.entries(ship.cargo) as [ResourceId, number][]).filter(([, qty]) => qty > 0)
  );
</script>

<ul class="hold" data-testid="hold">
  {#each gas as [id, qty] (id)}
    <li>
      <span>
        <span class="gas-dot gas-{RESOURCES[id].colour}" aria-hidden="true"></span>
        {RESOURCES[id].name}
      </span>
      <span data-cue="hold-{id}">{qty}</span>
    </li>
  {/each}
  {#each ship.stored as module, index (`${index}:${module.type}${module.grade}`)}
    <li>
      <span class="with-icon">
        <ModuleIcon type={module.type} grade={module.grade} size={28} still />
        <span class="stack">
          <span>{moduleName(module)}</span>
          <small>{SLOT_KIND_NAMES[MODULES[module.type].slot]} · {MODULE_BULK} units</small>
        </span>
      </span>
      {#if resale}
        <button onclick={() => controller.sellModule(index)}>
          <span class="sr-only">Sell {moduleName(module)} ·</span>
          <span aria-hidden="true">Sell ·</span>
          {resale[index]}
        </button>
      {:else}
        <button class="danger" onclick={() => controller.jettison(index)}>Jettison</button>
      {/if}
    </li>
  {/each}
  {#if gas.length === 0 && ship.stored.length === 0}
    <li class="empty">Empty.</li>
  {/if}
</ul>

<style>
  .hold {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    min-height: 2.75rem;
    padding: var(--space-2) 0;
    border-bottom: 1px solid var(--line);
  }
  li:last-child {
    border-bottom: 0;
  }
  button {
    min-height: 2.25rem;
    padding: 0 var(--space-3);
  }
  .with-icon {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }
  .stack {
    display: grid;
    gap: 2px;
  }
  .stack small {
    font-size: 0.75rem;
  }
</style>

<script lang="ts">
  import type { GameController } from '../../app/gameController';
  import { slotKindOf, type SlotId } from '../../domain/ship/hulls';
  import { isCoreKind, MODULES, moduleName, SLOT_KIND_NAMES } from '../../domain/ship/modules';
  import { moduleFacts } from '../../domain/ship/moduleStats';
  import { shipStats, statChanges, type Ship, type ShipStats } from '../../domain/ship/ship';
  import { fitModule } from '../../domain/ship/fitting';
  import ModuleIcon, { GRADE_COLORS, GRADE_NAMES } from '../ModuleIcon.svelte';

  /**
   * A group of the hull's slots. Tapping one opens its drawer: what is fitted, and the spares in
   * the hold that fit there, with what each would change.
   */
  let {
    slots,
    ship,
    stats,
    fighting,
    controller,
    selected = $bindable()
  }: {
    slots: SlotId[];
    ship: Ship;
    stats: ShipStats;
    /** Modules cannot be moved in the middle of a fight. */
    fighting: boolean;
    controller: GameController;
    /** The slot whose drawer is open, shared by every group. */
    selected: SlotId | null;
  } = $props();

  const label = (slot: SlotId): string => {
    const kind = slotKindOf(slot);
    if (isCoreKind(kind)) return slot === 'containment' ? 'Gas tank' : SLOT_KIND_NAMES[kind];
    return `${SLOT_KIND_NAMES[kind]} ${slot.slice(-1)}`;
  };

  /** The spares in the hold a slot takes, with their index in the hold. */
  const sparesFor = (slot: SlotId) =>
    ship.stored
      .map((module, index) => ({ module, index }))
      .filter(({ module }) => MODULES[module.type].slot === slotKindOf(slot));

  /** What fitting the spare at `index` in `slot` would change. */
  function changesOf(index: number, slot: SlotId): string[] {
    const result = fitModule(ship, index, slot);
    return result.ok ? statChanges(stats, shipStats(result.ship)) : [];
  }
</script>

<ul class="slots">
  {#each slots as slot (slot)}
    {@const module = ship.fitted[slot]}
    {@const spares = sparesFor(slot)}
    <li>
      <button
        class="slot"
        class:vacant={!module}
        aria-pressed={selected === slot}
        aria-label="{label(slot)}: {module ? moduleName(module) : 'empty'}"
        data-testid="slot-{slot}"
        onclick={() => (selected = selected === slot ? null : slot)}
      >
        {#if module}
          <ModuleIcon type={module.type} grade={module.grade} size={28} still />
        {:else}
          <span class="socket" aria-hidden="true"></span>
        {/if}
        <span class="slot-label">{label(slot)}</span>
        <span class="slot-name">{module ? moduleName(module) : '—'}</span>
        {#if spares.length > 0}<span class="spare" aria-hidden="true">{spares.length}</span>{/if}
      </button>
      {#if selected === slot}
        <div class="drawer">
          {#if module}
            <p class="detail">
              <span style:color={GRADE_COLORS[module.grade]}>{GRADE_NAMES[module.grade]}</span>
              · {moduleFacts(module).join(' · ')}
            </p>
            {#if !(isCoreKind(slotKindOf(slot)) && module.grade === 0)}
              <button disabled={fighting} onclick={() => controller.unfitModule(slot)}>
                {module.grade === 0 ? 'Scrap' : 'Move to hold'}
              </button>
            {/if}
          {/if}
          {#if spares.length > 0}
            <ul class="options">
              {#each spares as { module: m, index } (index)}
                <li>
                  <ModuleIcon type={m.type} grade={m.grade} size={28} still />
                  <span class="stack">
                    <span>{moduleName(m)}</span>
                    {#each changesOf(index, slot) as c (c)}<small class="good">{c}</small>{/each}
                  </span>
                  <button
                    class="primary"
                    disabled={fighting}
                    onclick={() => controller.fitModule(index, slot)}
                  >
                    Fit
                  </button>
                </li>
              {/each}
            </ul>
          {:else if !module}
            <p class="empty">Nothing in the hold fits.</p>
          {/if}
        </div>
      {/if}
    </li>
  {/each}
</ul>

<style>
  .slots,
  .options {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .slots > li {
    border-bottom: 1px solid var(--line);
  }
  .slots > li:last-child {
    border-bottom: 0;
  }
  .slot {
    display: grid;
    grid-template-columns: 28px 6.5rem 1fr auto;
    align-items: center;
    gap: var(--space-3);
    width: 100%;
    min-height: 3rem;
    padding: var(--space-2) 0;
    border: 0;
    border-radius: 0;
    background: none;
    text-align: left;
  }
  .slot:not(:disabled):hover {
    background: none;
  }
  .slot:not(:disabled):hover .slot-name,
  .slot[aria-pressed='true'] .slot-name {
    color: #fff;
  }
  .slot-label {
    color: var(--faint);
    font-size: 0.68rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .slot.vacant .slot-name {
    color: var(--faint);
  }
  .socket {
    width: 28px;
    height: 28px;
    border: 1px dashed var(--line-strong);
    border-radius: 5px;
  }
  .spare {
    color: var(--accent);
    font-size: 0.75rem;
  }
  .drawer {
    display: grid;
    justify-items: start;
    gap: var(--space-3);
    padding: 0 0 var(--space-4) calc(28px + var(--space-3));
  }
  .detail {
    margin: 0;
    color: var(--muted);
    font-size: 0.8rem;
  }
  .drawer button {
    min-height: 2.25rem;
    padding: 0 var(--space-3);
  }
  .options {
    width: 100%;
    gap: var(--space-2);
  }
  .options li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .stack {
    display: grid;
    flex: 1;
    gap: 2px;
  }
  .stack small {
    font-size: 0.75rem;
  }
</style>

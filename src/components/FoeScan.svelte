<script lang="ts">
  import { foeStats, matchup, type Foe } from '../domain/travel/combat';
  import { DOCTRINES } from '../domain/ship/doctrines';
  import { HULLS, slotKindOf, slotsOf } from '../domain/ship/hulls';
  import { DAMAGE_INFO, moduleName } from '../domain/ship/modules';
  import type { Ship, ShipStats } from '../domain/ship/ship';
  import ModuleIcon from './ModuleIcon.svelte';
  import ShipPreview from './ShipPreview.svelte';

  /** The radar's read of a foe before a fight: its build, as far as the radar reaches, and odds. */
  let { foe, ship, stats }: { foe: Foe; ship: Ship; stats: ShipStats } = $props();

  const doctrine = $derived(DOCTRINES[foe.doctrine]);
  const theirs = $derived(foeStats(foe));
  const odds = $derived(matchup(ship, foe));
  const intel = $derived(stats.intel);
  const modules = $derived(
    slotsOf(foe.look.hull)
      .filter((s) => !['cargo', 'containment'].includes(slotKindOf(s)))
      .map((slot) => ({
        slot,
        module: foe.fitted[slot],
        known: slotKindOf(slot) === 'weapon' ? intel >= 1 : intel >= 2
      }))
  );
  const VERDICTS = {
    favourable: 'Favourable',
    even: 'Even',
    risky: 'Risky',
    deadly: 'Deadly'
  } as const;
</script>

<div class="foe-scan">
  <ShipPreview look={foe.look} size={44} />
  <div class="body">
    <p class="title">
      {doctrine.name}
      {HULLS[foe.look.hull].name.toLowerCase()}
      {#if intel >= 1}
        <span class="verdict verdict-{odds.verdict}" data-testid="verdict">
          {VERDICTS[odds.verdict]}
        </span>
      {/if}
    </p>
    <ul class="mods">
      {#each modules as m (m.slot)}
        <li title={m.known && m.module ? moduleName(m.module) : 'Unknown'}>
          {#if m.known && m.module}
            <ModuleIcon type={m.module.type} grade={m.module.grade} size={22} still />
          {:else}
            <span class="socket">{m.known ? '' : '?'}</span>
          {/if}
        </li>
      {/each}
      {#if intel >= 1}
        {#each theirs.weapons as w (w.slot)}
          <li class="dmg" style:color={DAMAGE_INFO[w.spec.type].color}>
            {DAMAGE_INFO[w.spec.type].name}
          </li>
        {/each}
      {/if}
    </ul>
  </div>
</div>

<style>
  .foe-scan {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    margin: var(--space-4) 0;
    padding: var(--space-3) 0;
    border-top: 1px solid var(--line);
    border-bottom: 1px solid var(--line);
    text-align: left;
  }
  .body {
    display: grid;
    gap: var(--space-2);
    min-width: 0;
  }
  .title {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin: 0;
    font-size: 0.85rem;
  }
  .verdict {
    color: var(--muted);
  }
  .verdict-favourable {
    color: var(--good);
  }
  .verdict-risky {
    color: var(--gold);
  }
  .verdict-deadly {
    color: var(--bad);
  }
  .mods {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .socket {
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border: 1px dashed var(--line-strong);
    border-radius: 4px;
    color: var(--faint);
    font-size: 0.7rem;
  }
  .dmg {
    margin-left: var(--space-2);
    font-size: 0.72rem;
  }
</style>

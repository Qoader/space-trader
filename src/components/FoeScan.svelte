<script lang="ts">
  import { scale } from 'svelte/transition';
  import { backOut } from 'svelte/easing';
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
    favourable: { text: 'Favourable', icon: '▲' },
    even: { text: 'Even fight', icon: '◆' },
    risky: { text: 'Risky', icon: '▼' },
    deadly: { text: 'Deadly', icon: '☠' }
  } as const;
</script>

<div class="foe-scan" in:scale={{ start: 0.92, duration: 320, easing: backOut }}>
  <span class="scan-sweep" aria-hidden="true"></span>
  <div class="scan-ship">
    <ShipPreview look={foe.look} size={54} />
  </div>
  <div class="scan-body">
    <p class="scan-title">
      <span aria-hidden="true">{doctrine.icon}</span>
      {doctrine.name}
      {HULLS[foe.look.hull].name.toLowerCase()}
      {#if intel >= 1}
        <span class="verdict verdict-{odds.verdict}" data-testid="verdict">
          {VERDICTS[odds.verdict].icon}
          {VERDICTS[odds.verdict].text}
        </span>
      {/if}
    </p>
    <ul class="scan-mods">
      {#each modules as m (m.slot)}
        <li title={m.known && m.module ? moduleName(m.module) : 'Unknown'}>
          {#if m.known && m.module}
            <ModuleIcon type={m.module.type} grade={m.module.grade} size={26} still />
          {:else}
            <span class="socket">{m.known ? '–' : '?'}</span>
          {/if}
        </li>
      {/each}
    </ul>
    <p class="scan-tip">
      {#if intel === 0}
        📡 Your radar cannot read their loadout. A better radar would.
      {:else}
        {#each theirs.weapons as w (w.slot)}<span style:color={DAMAGE_INFO[w.spec.type].color}>
            {DAMAGE_INFO[w.spec.type].icon}
          </span>{/each}
        {doctrine.counter}
      {/if}
    </p>
  </div>
</div>

<style>
  .foe-scan {
    position: relative;
    display: flex;
    gap: 0.6rem;
    align-items: center;
    margin: 0.2rem 0 0.6rem;
    padding: 0.45rem 0.55rem;
    border: 1px solid #58c4ff44;
    border-radius: 0.7rem;
    background: #04121fcc;
    overflow: hidden;
    text-align: left;
  }
  .scan-sweep {
    position: absolute;
    inset: 0;
    background: linear-gradient(90deg, transparent, #58c4ff22, transparent);
    animation: sweep 2.2s ease-in-out infinite;
    pointer-events: none;
  }
  @keyframes sweep {
    from {
      transform: translateX(-100%);
    }
    to {
      transform: translateX(100%);
    }
  }
  .scan-ship {
    flex: none;
    filter: drop-shadow(0 0 6px #ff5a6a88);
  }
  .scan-body {
    flex: 1;
    min-width: 0;
  }
  .scan-title {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    align-items: center;
    margin: 0;
    font-size: 0.8rem;
    font-weight: 700;
  }
  .verdict {
    margin-left: auto;
    padding: 0 0.45rem;
    border-radius: 99px;
    font-size: 0.66rem;
  }
  .verdict-favourable {
    background: #5fd38d2a;
    color: #9ff0c0;
  }
  .verdict-even {
    background: #ffd34d22;
    color: #ffe08a;
  }
  .verdict-risky {
    background: #ff9f4326;
    color: #ffc28a;
  }
  .verdict-deadly {
    background: #ff5a6a33;
    color: #ff9aa6;
    animation: throb 1s ease-in-out infinite;
  }
  @keyframes throb {
    50% {
      box-shadow: 0 0 10px #ff5a6a;
    }
  }
  .scan-mods {
    display: flex;
    flex-wrap: wrap;
    gap: 0.2rem;
    margin: 0.3rem 0;
    padding: 0;
    list-style: none;
  }
  .socket {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border: 1px dashed #ffffff40;
    border-radius: 7px;
    color: var(--muted);
    font-size: 0.75rem;
  }
  .scan-tip {
    margin: 0;
    color: var(--muted);
    font-size: 0.68rem;
    line-height: 1.3;
  }
</style>

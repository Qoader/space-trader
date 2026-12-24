<script lang="ts">
  import { pct } from '../format';
  import type { GameController } from '../../app/gameController';
  import {
    boardingChance,
    canBoard,
    canFire,
    hitChance,
    MAX_CHARGE,
    OVERCHARGE,
    readyAttack,
    SUBSYSTEMS,
    type Battle
  } from '../../domain/travel/combat';
  import { foeStats } from '../../domain/travel/foes';
  import { weaponEdge } from '../../domain/travel/intel';
  import type { ShipStats } from '../../domain/ship/ship';
  import { DAMAGE_INFO } from '../../domain/ship/modules';
  import ModuleIcon from '../ModuleIcon.svelte';

  /** The captain's weapons and the actions open this round. */
  let {
    battle,
    stats,
    busy,
    controller
  }: { battle: Battle; stats: ShipStats; busy: boolean; controller: GameController } = $props();

  let aiming = $state(false);
  // A new round always starts with the plain actions.
  $effect(() => {
    void battle.round;
    aiming = false;
  });

  const foe = $derived(foeStats(battle.foe));
  const weapons = $derived(
    stats.weapons.map((w) => ({
      ...w,
      ready: !(battle.you.cooldowns[w.slot] ?? 0),
      chance: hitChance(w.spec, stats, foe, battle.them, 0),
      edge: weaponEdge(w.spec, foe, battle.them.shield)
    }))
  );
  const volleyChance = $derived(
    weapons.filter((w) => w.ready).reduce((best, w) => Math.max(best, w.chance), 0)
  );
  /** Whether a volley can go out this round: guns online and a weapon ready. */
  const armed = $derived(canFire(stats, battle.you));
  /** What the volley would deal, from the weapons that fire this round. */
  const attack = $derived(readyAttack(stats, battle.you, battle.boost.attack));
  const edgeMark = (e: number) => (e >= 1.25 ? '▲' : e <= 0.75 ? '▼' : '');
</script>

<ul class="weapons" aria-label="Your weapons">
  {#each weapons as w (w.slot)}
    <li class:reloading={!w.ready} style:--c={DAMAGE_INFO[w.spec.type].color}>
      <ModuleIcon type={w.module.type} grade={w.module.grade} size={26} still />
      <span>
        {w.ready ? pct(w.chance) : 'Reload'}
        {#if edgeMark(w.edge)}<b class:up={w.edge > 1}>{edgeMark(w.edge)}</b>{/if}
      </span>
    </li>
  {/each}
  {#if weapons.length === 0}<li>No weapons</li>{/if}
</ul>
{#if aiming}
  <div class="actions">
    {#each SUBSYSTEMS as sub (sub)}
      <button disabled={busy || !armed} onclick={() => controller.battleAction('target', sub)}>
        Hit their {sub}
      </button>
    {/each}
    <button onclick={() => (aiming = false)}>Back</button>
  </div>
{:else}
  <div class="actions">
    <button
      class="primary"
      disabled={busy || !armed}
      onclick={() => controller.battleAction('fire')}
    >
      Fire
      <small>{armed ? `${attack} · ${pct(volleyChance)}` : '—'}</small>
    </button>
    <button disabled={busy} onclick={() => controller.battleAction('brace')}>Brace</button>
    <button
      class="overcharge"
      class:ready={battle.you.charge >= MAX_CHARGE && armed}
      disabled={busy || !armed || battle.you.charge < MAX_CHARGE}
      onclick={() => controller.battleAction('overcharge')}
    >
      Overcharge
      <small>×{(OVERCHARGE + stats.overcharge).toFixed(1)}</small>
    </button>
    <button class="danger" disabled={busy} onclick={() => controller.battleAction('flee')}>
      Flee
      <small>{battle.you.disabled.engine ? '—' : pct(battle.escape)}</small>
    </button>
    {#if canBoard(battle)}
      <button disabled={busy} onclick={() => controller.battleAction('board')}>
        Board
        <small>{pct(boardingChance(battle))}</small>
      </button>
    {/if}
    {#if stats.calledShots}
      <button disabled={busy || !armed} onclick={() => (aiming = true)}>Called shot</button>
    {/if}
  </div>
{/if}

<style>
  .weapons {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin: 0 0 var(--space-3);
    padding: 0;
    list-style: none;
  }
  .weapons li {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: 0.78rem;
  }
  .weapons li.reloading {
    opacity: 0.4;
  }
  .weapons b {
    color: var(--bad);
    font-weight: 400;
  }
  .weapons b.up {
    color: var(--good);
  }
  .actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-2);
  }
  .actions button {
    display: flex;
    align-items: baseline;
    justify-content: center;
    gap: var(--space-2);
  }
  .actions small {
    color: inherit;
    opacity: 0.6;
    font-size: 0.72rem;
    font-weight: 400;
  }
  .overcharge.ready {
    border-color: var(--gold);
    color: var(--gold);
  }
</style>

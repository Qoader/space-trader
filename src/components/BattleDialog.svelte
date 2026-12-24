<script lang="ts">
  import { untrack } from 'svelte';
  import { Tween } from 'svelte/motion';
  import { cubicOut } from 'svelte/easing';
  import type { GameController } from '../app/gameController';
  import { foeStats } from '../domain/travel/foes';
  import { canFire, hitChance, readyWeapons, type Battle } from '../domain/travel/combat';
  import type { Ship, ShipStats } from '../domain/ship/ship';
  import { DOCTRINES } from '../domain/ship/doctrines';
  import { HULLS } from '../domain/ship/hulls';
  import type { DamageType } from '../domain/ship/modules';
  import { BattlePlayback, type Sound, type Who } from './battle/playback.svelte';
  import BattleArena from './battle/BattleArena.svelte';
  import BattleBars from './battle/BattleBars.svelte';
  import BattleScan from './battle/BattleScan.svelte';
  import BattleActions from './battle/BattleActions.svelte';
  import BattleResult from './battle/BattleResult.svelte';

  let {
    battle,
    ship,
    stats,
    controller,
    play
  }: {
    battle: Battle;
    ship: Ship;
    stats: ShipStats;
    controller: GameController;
    play: Sound;
  } = $props();

  let dialog: HTMLDialogElement;
  $effect(() => {
    if (!dialog.open) dialog.showModal();
  });

  const foe = $derived(foeStats(battle.foe));
  /** What the radar reads: 1 weapons, 2 the full loadout, 3 the foe's intent. */
  const intel = $derived(stats.intel);
  /** The foe's best chance to hit with the weapons it can fire this round; null if none. */
  const foeHits = $derived(
    canFire(foe, battle.them)
      ? Math.max(
          ...readyWeapons(foe, battle.them).map((w) =>
            hitChance(w.spec, foe, stats, battle.you, battle.boost.dodge)
          )
        )
      : null
  );

  // Bars roll to their new values in step with the shots that changed them.
  const tween = (value: number) => new Tween(value, { duration: 420, easing: cubicOut });
  const foeHull = tween(untrack(() => battle.foe.hull));
  const foeShield = tween(untrack(() => battle.them.shield));
  const myHull = tween(untrack(() => ship.hull));
  const myShield = tween(untrack(() => battle.you.shield));

  function weaponType(who: Who, weapon: string): DamageType {
    const list = who === 'you' ? stats.weapons : foe.weapons;
    return list.find((w) => w.module.type === weapon)?.spec.type ?? 'energy';
  }
  const playback = new BattlePlayback(
    (name, intensity) => play(name, intensity),
    (who, weapon) => weaponType(who, weapon)
  );

  let showResult = $state(untrack(() => battle.outcome !== null));
  let seenRound = untrack(() => battle.round);

  // A new round: play its events, then roll the bars and maybe show the result.
  $effect(() => {
    const { round, events, outcome, foe: f, you, them } = battle;
    const hull = ship.hull;
    if (round === seenRound) return;
    seenRound = round;
    untrack(() =>
      playback.playRound(
        events,
        () => {
          foeHull.target = f.hull;
          foeShield.target = them.shield;
          myHull.target = hull;
          myShield.target = you.shield;
        },
        () => {
          if (!outcome) return;
          if (outcome === 'won') play('blast', 3);
          setTimeout(() => (showResult = true), outcome === 'won' ? 650 : 250);
        }
      )
    );
  });

  const share = (value: number, max: number) => (max ? value / max : 0);
</script>

<dialog
  bind:this={dialog}
  class="battle"
  aria-labelledby="battle-title"
  oncancel={(e) => e.preventDefault()}
>
  <header>
    <div>
      <h2 id="battle-title">{battle.foe.name}</h2>
      <p>{DOCTRINES[battle.foe.doctrine].name} {HULLS[battle.foe.look.hull].name.toLowerCase()}</p>
    </div>
    <span class="round">Round {battle.round + 1}</span>
  </header>

  <BattleArena
    {battle}
    look={ship.look}
    {playback}
    {showResult}
    {intel}
    myShield={share(myShield.current, battle.you.maxShield)}
    foeShield={share(foeShield.current, battle.them.maxShield)}
    foeHull={share(foeHull.current, battle.foe.maxHull)}
  />

  <div class="bars">
    <BattleBars
      who="you"
      side={battle.you}
      hull={myHull.current}
      maxHull={stats.maxHull}
      shield={myShield.current}
    />
    <BattleBars
      who="foe"
      side={battle.them}
      hull={foeHull.current}
      maxHull={battle.foe.maxHull}
      shield={foeShield.current}
      note={foeHits === null ? '— to hit' : `${Math.round(foeHits * 100)}% to hit`}
    />
  </div>

  <BattleScan foe={battle.foe} {intel} />

  {#if showResult && battle.outcome}
    <BattleResult {battle} outcome={battle.outcome} onclose={() => controller.closeBattle()} />
  {:else}
    <BattleActions {battle} {stats} busy={playback.busy} {controller} />
  {/if}
</dialog>

<style>
  .round {
    color: var(--faint);
    font-size: 0.68rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    white-space: nowrap;
  }
  .bars {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-5);
    margin: var(--space-4) 0;
  }
</style>

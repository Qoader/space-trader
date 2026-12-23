<script lang="ts">
  import { untrack } from 'svelte';
  import { Tween } from 'svelte/motion';
  import { cubicOut } from 'svelte/easing';
  import type { GameController } from '../app/gameController';
  import {
    BOARDING_BONUS,
    boardingChance,
    canBoard,
    foeStats,
    hitChance,
    MAX_CHARGE,
    OVERCHARGE,
    SUBSYSTEMS,
    type Battle,
    type BattleEvent,
    type Subsystem
  } from '../domain/travel/combat';
  import { RESOURCES } from '../domain/economy/resources';
  import type { Ship, ShipStats } from '../domain/ship/ship';
  import { DOCTRINES } from '../domain/ship/doctrines';
  import { HULLS, slotKindOf, slotsOf } from '../domain/ship/hulls';
  import {
    DAMAGE_INFO,
    moduleName,
    type DamageType,
    type Module,
    type SlotKind
  } from '../domain/ship/modules';
  import ShipPreview from './ShipPreview.svelte';
  import ModuleIcon from './ModuleIcon.svelte';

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
    play: (name: 'laser' | 'blast' | 'shield', intensity?: number) => void;
  } = $props();

  let dialog: HTMLDialogElement;
  $effect(() => {
    if (!dialog.open) dialog.showModal();
  });

  const pct = (p: number) => `${Math.round(p * 100)}%`;
  const foe = $derived(foeStats(battle.foe));
  const doctrine = $derived(DOCTRINES[battle.foe.doctrine]);
  /** What the radar reads: 1 weapons, 2 the full loadout, 3 the foe's intent. */
  const intel = $derived(stats.intel);

  // Bars roll to their new values in step with the shots that changed them.
  const tween = (value: number) => new Tween(value, { duration: 420, easing: cubicOut });
  const foeHull = tween(untrack(() => battle.foe.hull));
  const foeShield = tween(untrack(() => battle.them.shield));
  const myHull = tween(untrack(() => ship.hull));
  const myShield = tween(untrack(() => battle.you.shield));

  type Beam = {
    key: number;
    from: 'you' | 'foe';
    heavy: boolean;
    hit: boolean;
    type: DamageType;
    lane: number;
  };
  type Float = { key: number; side: 'you' | 'foe'; text: string; tone: string; lane: number };
  let beams = $state<Beam[]>([]);
  let floats = $state<Float[]>([]);
  let shake = $state<'you' | 'foe' | null>(null);
  let flare = $state<'you' | 'foe' | null>(null);
  let fleeing = $state<'you' | 'foe' | null>(null);
  /** A boarding party's grapple: shown while it plays. */
  let grapple = $state<'ok' | 'fail' | null>(null);
  let busy = $state(false);
  let aiming = $state(false);
  let showResult = $state(untrack(() => battle.outcome !== null));
  let seenRound = untrack(() => battle.round);
  let key = 0;
  let lane = 0;

  const later = (ms: number, fn: () => void) => setTimeout(fn, ms);

  function pulse(side: 'you' | 'foe', what: 'shake' | 'flare') {
    if (what === 'shake') {
      shake = null;
      requestAnimationFrame(() => (shake = side));
      later(450, () => shake === side && (shake = null));
    } else {
      flare = null;
      requestAnimationFrame(() => (flare = side));
      later(600, () => flare === side && (flare = null));
    }
  }

  function float(side: 'you' | 'foe', text: string, tone: string) {
    const f = { key: ++key, side, text, tone, lane: lane++ % 3 };
    floats = [...floats, f];
    later(1300, () => (floats = floats.filter((x) => x.key !== f.key)));
  }

  const SUBSYSTEM_NAMES: Record<Subsystem, string> = {
    weapons: 'weapons',
    shields: 'shields',
    engine: 'engine'
  };
  const other = (who: 'you' | 'foe') => (who === 'you' ? 'foe' : 'you');

  /** Plays one event; returns how long to wait before the next. */
  function playEvent(event: BattleEvent, rolled: () => void): void {
    const target = other(event.who);
    switch (event.kind) {
      case 'hit':
      case 'miss':
      case 'intercepted': {
        const heavy = event.kind === 'hit' && event.heavy;
        const type: DamageType =
          event.kind === 'hit' ? event.damageType : weaponType(event.who, event.weapon);
        const beam = {
          key: ++key,
          from: event.who,
          heavy,
          hit: event.kind === 'hit',
          type,
          lane: lane++ % 3
        };
        beams = [...beams, beam];
        later(600, () => (beams = beams.filter((b) => b.key !== beam.key)));
        play(heavy || type === 'explosive' ? 'blast' : 'laser', heavy ? 2 : 1);
        later(type === 'explosive' ? 320 : 180, () => {
          if (event.kind === 'miss') return float(target, 'miss', 'miss');
          if (event.kind === 'intercepted') {
            play('shield');
            return float(target, 'shot down!', 'intercept');
          }
          if (event.shield > 0) {
            play('shield');
            pulse(target, 'flare');
            float(target, `−${event.shield} ⛨`, 'shield');
          }
          if (event.damage > 0) {
            pulse(target, 'shake');
            later(event.shield > 0 ? 140 : 0, () =>
              float(
                target,
                `−${event.damage}${event.crit ? ' crit!' : heavy ? '!' : ''}`,
                heavy || event.crit ? 'heavy' : 'hull'
              )
            );
          }
          rolled();
        });
        break;
      }
      case 'brace':
        play('shield');
        pulse(event.who, 'flare');
        if (event.shield > 0) float(event.who, `+${event.shield} ⛨`, 'shield');
        float(event.who, event.who === 'you' ? '+2 ⚡ braced' : 'braced', 'charge');
        rolled();
        break;
      case 'flee':
        if (event.ok) fleeing = event.who;
        else float(event.who, 'no escape!', 'miss');
        break;
      case 'jammed':
        float(event.who, 'guns jammed', 'jam');
        break;
      case 'jam':
        play('shield', 0.6);
        float(target, 'ϟ jammed!', 'jam');
        break;
      case 'disable':
        play('blast', 1);
        pulse(target, 'shake');
        float(target, `${SUBSYSTEM_NAMES[event.subsystem]} offline!`, 'disable');
        break;
      case 'repair':
        float(event.who, `+${event.hull} 🔧`, 'repair');
        rolled();
        break;
      case 'idle':
        float(event.who, 'reloading', 'miss');
        break;
      case 'board':
        grapple = event.ok ? 'ok' : 'fail';
        play(event.ok ? 'shield' : 'blast', 1);
        later(380, () => {
          float('foe', event.ok ? 'boarded!' : 'repelled!', event.ok ? 'heavy' : 'miss');
          if (!event.ok) pulse('you', 'shake');
        });
        later(event.ok ? 1400 : 700, () => (grapple = null));
        break;
    }
  }

  function weaponType(who: 'you' | 'foe', weapon: string): DamageType {
    const list = who === 'you' ? stats.weapons : foe.weapons;
    return list.find((w) => w.module.type === weapon)?.spec.type ?? 'energy';
  }

  // A new round: play its events one after another, then roll the bars and maybe show the result.
  $effect(() => {
    const { round, events, outcome, foe: f, you, them } = battle;
    const hull = ship.hull;
    if (round === seenRound) return;
    seenRound = round;
    untrack(() => {
      busy = true;
      aiming = false;
      const roll = () => {
        foeHull.target = f.hull;
        foeShield.target = them.shield;
        myHull.target = hull;
        myShield.target = you.shield;
      };
      let at = 0;
      let previous: BattleEvent | null = null;
      for (const event of events) {
        const volley =
          previous &&
          previous.who === event.who &&
          ['hit', 'miss', 'intercepted'].includes(previous.kind) &&
          ['hit', 'miss', 'intercepted'].includes(event.kind);
        at += previous ? (volley ? 230 : 480) : 0;
        later(at, () => playEvent(event, roll));
        previous = event;
      }
      later(at + 520, () => {
        roll();
        busy = false;
        if (outcome) {
          if (outcome === 'won') play('blast', 3);
          later(outcome === 'won' ? 650 : 250, () => (showResult = true));
        }
      });
    });
  });

  const foePct = $derived(foeHull.current / battle.foe.maxHull);
  const RESULT: Record<NonNullable<Battle['outcome']>, { title: string; tone: string }> = {
    won: { title: 'Victory', tone: 'good' },
    routed: { title: 'They fled', tone: 'good' },
    fled: { title: 'Escaped', tone: 'neutral' },
    lost: { title: 'Shot down', tone: 'bad' }
  };

  /** How much better than plain a weapon does against the foe's shields and hull. */
  function edge(type: DamageType, vsShield: number, vsHull: number, pierce: number): number {
    const shieldEdge = foe.shield > 0 ? vsShield / foe.shieldTaken[type] : 1;
    const hullEdge = vsHull * (1 - foe.armour * (1 - pierce));
    return foe.shield > 0 && battle.them.shield > 0 ? shieldEdge : hullEdge;
  }
  const myWeapons = $derived(
    stats.weapons.map((w) => ({
      ...w,
      ready: !(battle.you.cooldowns[w.slot] ?? 0),
      chance: hitChance(w.spec, stats, foe, battle.them, 0),
      edge: edge(w.spec.type, w.spec.vsShield, w.spec.vsHull, w.spec.pierce)
    }))
  );
  const volleyChance = $derived(
    myWeapons.filter((w) => w.ready).reduce((best, w) => Math.max(best, w.chance), 0)
  );
  const foeHits = $derived(
    foe.weapons.length
      ? Math.max(
          ...foe.weapons.map((w) => hitChance(w.spec, foe, stats, battle.you, battle.boost.dodge))
        )
      : 0
  );
  const jammed = $derived(battle.you.jammed > 0 || !!battle.you.disabled.weapons);

  /** The foe's modules the radar reads, by slot kind; unknown ones show as sockets. */
  const scan = $derived(
    slotsOf(battle.foe.look.hull)
      .map((slot) => ({ slot, kind: slotKindOf(slot), module: battle.foe.fitted[slot] }))
      .filter((s) => !['cargo', 'containment'].includes(s.kind))
      .map((s) => ({ ...s, known: readable(s.kind) }))
  );
  function readable(kind: SlotKind): boolean {
    if (kind === 'weapon') return intel >= 1;
    return intel >= 2;
  }
  const INTENTS = {
    fire: 'Firing',
    brace: 'Bracing',
    overcharge: 'Charging'
  } as const;
  const statusOf = (side: Battle['you']) => [
    ...(side.jammed ? ['Jammed'] : []),
    ...SUBSYSTEMS.filter((s) => side.disabled[s]).map(
      (s) => `${SUBSYSTEM_NAMES[s]} off ${side.disabled[s]}`
    )
  ];
  const fmtEdge = (e: number) => (e >= 1.25 ? '▲' : e <= 0.75 ? '▼' : '');
  const icon = (m: Module | undefined) => m;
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
      <p>{doctrine.name} {HULLS[battle.foe.look.hull].name.toLowerCase()}</p>
    </div>
    <span class="round">Round {battle.round + 1}</span>
  </header>

  <div class="arena" class:won={showResult && battle.outcome === 'won'}>
    {#if !battle.outcome && intel >= 3}
      <span class="intent intent-{battle.intent}" data-testid="foe-intent">
        {INTENTS[battle.intent]}
      </span>
    {/if}
    <div
      class="combatant you"
      class:shake={shake === 'you'}
      class:gone={fleeing === 'you'}
      class:dead={showResult && battle.outcome === 'lost'}
      class:jammed={battle.you.jammed > 0}
    >
      <span
        class="bubble"
        class:flare={flare === 'you'}
        style:--s={battle.you.maxShield ? myShield.current / battle.you.maxShield : 0}
      ></span>
      <div class="hull-art"><ShipPreview look={ship.look} size={78} thrust /></div>
    </div>
    <div
      class="combatant foe"
      class:shake={shake === 'foe'}
      class:gone={fleeing === 'foe'}
      class:dead={battle.outcome === 'won' && showResult}
      class:smoking={foePct < 0.35}
      class:jammed={battle.them.jammed > 0 || !!battle.them.disabled.weapons}
      class:charging={intel >= 3 && battle.intent === 'overcharge' && !battle.outcome}
    >
      <span
        class="bubble"
        class:flare={flare === 'foe'}
        style:--s={battle.them.maxShield ? foeShield.current / battle.them.maxShield : 0}
      ></span>
      <div class="hull-art"><ShipPreview look={battle.foe.look} size={78} thrust /></div>
    </div>
    {#if grapple}
      <span class="grapple grapple-{grapple}" aria-hidden="true">
        {#each Array.from({ length: 6 }, (_, i) => i) as i (i)}<i style:--i={i}></i>{/each}
      </span>
    {/if}
    {#each beams as beam (beam.key)}
      <span
        class="beam from-{beam.from} type-{beam.type} lane-{beam.lane}"
        class:heavy={beam.heavy}
        class:miss={!beam.hit}
        style:--c={DAMAGE_INFO[beam.type].color}
      ></span>
    {/each}
    {#each floats as f (f.key)}
      <span class="float side-{f.side} tone-{f.tone} lane-{f.lane}">{f.text}</span>
    {/each}
    {#if battle.outcome === 'won' && showResult}
      <span class="explosion" aria-hidden="true">
        {#each Array.from({ length: 12 }, (_, i) => i) as i (i)}
          <i style:--a="{i * 30}deg" style:--d="{40 + (i % 3) * 18}px"></i>
        {/each}
      </span>
    {/if}
  </div>

  <div class="bars">
    <div class="side">
      <span class="who">You</span>
      <span class="bar hull" title="Hull">
        <i style:--f={myHull.current / stats.maxHull}></i>
        <b>{Math.round(myHull.current)}</b>
      </span>
      <span class="bar shield" title="Shield">
        <i style:--f={battle.you.maxShield ? myShield.current / battle.you.maxShield : 0}></i>
        <b>{Math.round(myShield.current)}</b>
      </span>
      <span class="charge" aria-label="Charge {battle.you.charge} of {MAX_CHARGE}">
        {#each Array.from({ length: MAX_CHARGE }, (_, i) => i) as i (i)}
          <i class:lit={i < battle.you.charge}></i>
        {/each}
      </span>
      <span class="status">
        {#each statusOf(battle.you) as st (st)}<em>{st}</em>{/each}
      </span>
    </div>
    <div class="side foe-side">
      <span class="who">Foe</span>
      <span class="bar hull" title="Hull">
        <i style:--f={foeHull.current / battle.foe.maxHull}></i>
        <b data-testid="foe-hull">{Math.round(foeHull.current)}</b>
      </span>
      <span class="bar shield" title="Shield">
        <i style:--f={battle.them.maxShield ? foeShield.current / battle.them.maxShield : 0}></i>
        <b>{Math.round(foeShield.current)}</b>
      </span>
      <span class="charge foe-charge" aria-label="Foe charge {battle.them.charge} of {MAX_CHARGE}">
        {#each Array.from({ length: MAX_CHARGE }, (_, i) => i) as i (i)}
          <i class:lit={i < battle.them.charge}></i>
        {/each}
      </span>
      <span class="status">
        {#each statusOf(battle.them) as st (st)}<em>{st}</em>{/each}
        <em class="plain">{pct(foeHits)} to hit</em>
      </span>
    </div>
  </div>

  <ul class="scan" aria-label="Radar scan of the foe">
    {#each scan as s (s.slot)}
      <li class:unknown={!s.known} title={s.known && s.module ? moduleName(s.module) : 'Unknown'}>
        {#if s.known && icon(s.module)}
          <ModuleIcon type={s.module!.type} grade={s.module!.grade} size={28} still />
        {:else if s.known}
          <span class="socket"></span>
        {:else}
          <span class="socket">?</span>
        {/if}
      </li>
    {/each}
  </ul>

  {#if showResult && battle.outcome}
    {@const result = RESULT[battle.outcome]}
    <div class="result tone-{result.tone}">
      <strong>{result.title}</strong>
      {#if battle.outcome === 'won' && battle.boarded}
        <span class="gold">
          +{Math.round(battle.bounty * BOARDING_BONUS).toLocaleString('en-US')} · boarded
        </span>
      {:else if battle.outcome === 'won'}
        <span class="gold">+{battle.bounty.toLocaleString('en-US')}</span>
      {:else if battle.outcome === 'routed'}
        <span class="gold">+{Math.round(battle.bounty / 2).toLocaleString('en-US')}</span>
      {:else if battle.outcome === 'lost'}
        <span>Towed. Cargo lost.</span>
      {/if}
      {#if battle.loot?.resource}
        <span class="loot">
          <span class="gas-dot gas-{RESOURCES[battle.loot.resource].colour}" aria-hidden="true"
          ></span>
          {battle.loot.qty}
          {RESOURCES[battle.loot.resource].name}
        </span>
      {/if}
      {#if battle.loot?.module}
        <span class="loot loot-module">
          <ModuleIcon type={battle.loot.module.type} grade={battle.loot.module.grade} size={24} />
          {moduleName(battle.loot.module)}
        </span>
      {/if}
      <button class="primary" onclick={() => controller.closeBattle()}>Continue</button>
    </div>
  {:else}
    <ul class="my-weapons" aria-label="Your weapons">
      {#each myWeapons as w (w.slot)}
        <li class:reloading={!w.ready} style:--c={DAMAGE_INFO[w.spec.type].color}>
          <ModuleIcon type={w.module.type} grade={w.module.grade} size={26} still />
          <span>
            {w.ready ? pct(w.chance) : 'Reload'}
            {#if fmtEdge(w.edge)}<b class:up={w.edge > 1}>{fmtEdge(w.edge)}</b>{/if}
          </span>
        </li>
      {/each}
      {#if myWeapons.length === 0}<li class="none">No weapons</li>{/if}
    </ul>
    {#if aiming}
      <div class="actions called">
        {#each SUBSYSTEMS as sub (sub)}
          <button disabled={busy} onclick={() => controller.battleAction('target', sub)}>
            Hit their {sub}
          </button>
        {/each}
        <button onclick={() => (aiming = false)}>Back</button>
      </div>
    {:else}
      <div class="actions">
        <button
          class="primary"
          disabled={busy || jammed || myWeapons.length === 0}
          onclick={() => controller.battleAction('fire')}
        >
          Fire
          <small>{stats.attack + battle.boost.attack} · {pct(volleyChance)}</small>
        </button>
        <button disabled={busy} onclick={() => controller.battleAction('brace')}> Brace </button>
        <button
          class="overcharge"
          class:ready={battle.you.charge >= MAX_CHARGE && !jammed}
          disabled={busy || jammed || battle.you.charge < MAX_CHARGE}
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
          <button class="board" disabled={busy} onclick={() => controller.battleAction('board')}>
            Board
            <small>{pct(boardingChance(battle))}</small>
          </button>
        {/if}
        {#if stats.calledShots}
          <button class="called-shot" disabled={busy || jammed} onclick={() => (aiming = true)}>
            Called shot
          </button>
        {/if}
      </div>
    {/if}
  {/if}
</dialog>

<style>
  .combatant {
    position: absolute;
    top: 50%;
    width: 90px;
    height: 90px;
    margin-top: -45px;
    display: grid;
    place-items: center;
    transition:
      transform 0.6s var(--ease-out),
      opacity 0.6s;
  }
  .combatant.you {
    left: 8%;
    animation: bob 2.4s ease-in-out infinite;
  }
  .combatant.foe {
    right: 8%;
    animation: bob 2.1s ease-in-out infinite reverse;
  }
  .you .hull-art {
    transform: rotate(90deg);
  }
  .foe .hull-art {
    transform: rotate(-90deg);
  }
  @keyframes bob {
    50% {
      translate: 0 -5px;
    }
  }
  .combatant.shake {
    animation: shake 0.4s ease-in-out;
  }
  @keyframes shake {
    20% {
      transform: translate(-5px, 3px) rotate(-4deg);
    }
    40% {
      transform: translate(5px, -3px) rotate(4deg);
    }
    60% {
      transform: translate(-3px, 2px);
    }
  }
  .combatant.you.gone {
    transform: translateX(-160px) scale(0.6);
    opacity: 0;
  }
  .combatant.foe.gone {
    transform: translateX(160px) scale(0.6);
    opacity: 0;
  }
  .combatant.dead {
    animation: die 0.8s ease-in forwards;
  }
  @keyframes die {
    30% {
      filter: brightness(3);
    }
    to {
      transform: scale(0.3) rotate(40deg);
      opacity: 0;
      filter: brightness(2) blur(3px);
    }
  }
  .combatant.smoking::after {
    content: '';
    position: absolute;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: #888a;
    filter: blur(6px);
    animation: smoke 1s ease-out infinite;
  }
  @keyframes smoke {
    from {
      transform: translate(0, 0) scale(0.5);
      opacity: 0.8;
    }
    to {
      transform: translate(10px, -40px) scale(1.6);
      opacity: 0;
    }
  }
  .bubble {
    position: absolute;
    inset: 0;
    border-radius: 50%;
    border: 2px solid #58c4ff;
    background: radial-gradient(circle, transparent 55%, #58c4ff44);
    opacity: calc(var(--s) * 0.9);
    transition: opacity 0.3s;
  }
  .bubble.flare {
    animation: flare 0.55s ease-out;
  }
  @keyframes flare {
    30% {
      opacity: 1;
      transform: scale(1.12);
      box-shadow: 0 0 24px #58c4ff;
    }
  }
  .beam {
    position: absolute;
    top: 50%;
    left: calc(8% + 70px);
    right: calc(8% + 70px);
    height: 3px;
    margin-top: -1.5px;
    border-radius: 3px;
    background: linear-gradient(90deg, transparent, #ff6b7a, #fff);
    box-shadow: 0 0 10px #ff5a6a;
    transform-origin: left;
    animation: beam 0.45s ease-out forwards;
  }
  .beam.from-you {
    background: linear-gradient(90deg, transparent, #58c4ff, #fff);
    box-shadow: 0 0 10px #58c4ff;
  }
  .beam.from-foe {
    transform-origin: right;
    background: linear-gradient(270deg, transparent, #ff6b7a, #fff);
  }
  .beam.heavy {
    height: 9px;
    margin-top: -4.5px;
    background: linear-gradient(90deg, #ffd36e, #fff, #ffd36e);
    box-shadow:
      0 0 24px #ffd36e,
      0 0 50px #ff9a3c;
  }
  .beam.miss {
    rotate: -6deg;
    opacity: 0.6;
  }
  .beam.from-foe.miss {
    rotate: 6deg;
  }
  @keyframes beam {
    0% {
      transform: scaleX(0);
      opacity: 1;
    }
    40% {
      transform: scaleX(1);
      opacity: 1;
    }
    100% {
      transform: scaleX(1);
      opacity: 0;
    }
  }
  .float {
    position: absolute;
    top: 22%;
    font-weight: 800;
    font-size: 1rem;
    text-shadow: 0 2px 6px #000;
    pointer-events: none;
    animation: float-up 1.2s var(--ease-out) forwards;
  }
  .float.side-you {
    left: 12%;
  }
  .float.side-foe {
    right: 12%;
  }
  .tone-hull {
    color: #ff7a8a;
  }
  .tone-heavy {
    color: var(--gold);
    font-size: 1.5rem;
  }
  .tone-shield {
    color: #8fd8ff;
    font-size: 0.85rem;
  }
  .tone-miss {
    color: var(--muted);
    font-style: italic;
    font-size: 0.85rem;
  }
  .tone-charge {
    color: var(--gold);
    font-size: 0.8rem;
    margin-top: 1.2rem;
  }
  @keyframes float-up {
    from {
      transform: translateY(10px) scale(0.6);
      opacity: 0;
    }
    20% {
      transform: translateY(0) scale(1.15);
      opacity: 1;
    }
    to {
      transform: translateY(-34px) scale(1);
      opacity: 0;
    }
  }
  .explosion {
    position: absolute;
    right: calc(8% + 45px);
    top: 50%;
  }
  .explosion i {
    position: absolute;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--gold);
    box-shadow: 0 0 10px #ff9a3c;
    animation: shard 0.8s ease-out forwards;
  }
  @keyframes shard {
    to {
      transform: rotate(var(--a)) translateX(var(--d)) scale(0.2);
      opacity: 0;
    }
  }

  .combatant.charging .hull-art {
    filter: drop-shadow(0 0 10px var(--gold)) brightness(1.2);
    animation: charge-glow 0.7s ease-in-out infinite alternate;
  }
  @keyframes charge-glow {
    to {
      filter: drop-shadow(0 0 18px #ff9a3c) brightness(1.4);
    }
  }
  .combatant.jammed .hull-art {
    filter: hue-rotate(80deg) saturate(0.4);
    animation: jitter 0.25s steps(2) infinite;
  }
  @keyframes jitter {
    50% {
      translate: 1px -1px;
    }
  }
  .beam {
    background: linear-gradient(90deg, transparent, var(--c), #fff) !important;
    box-shadow: 0 0 10px var(--c) !important;
  }
  .beam.from-foe {
    background: linear-gradient(270deg, transparent, var(--c), #fff) !important;
  }
  .beam.lane-1 {
    translate: 0 -12px;
  }
  .beam.lane-2 {
    translate: 0 12px;
  }
  .beam.type-kinetic {
    height: 2px;
    background: repeating-linear-gradient(90deg, var(--c) 0 6px, transparent 6px 14px) !important;
    animation-duration: 0.25s;
  }
  .beam.type-explosive {
    height: 6px;
    border-radius: 6px;
    background: radial-gradient(circle at 100% 50%, #fff 0 3px, var(--c) 4px, transparent 70%)
      no-repeat !important;
    background-size: 30px 100% !important;
    animation: missile 0.55s ease-in forwards !important;
  }
  .beam.type-explosive.from-foe {
    background-position: 100% 0 !important;
    animation-name: missile-back !important;
  }
  @keyframes missile {
    from {
      background-position: 0 0;
      opacity: 1;
    }
    to {
      background-position: 100% 0;
      opacity: 0.8;
    }
  }
  @keyframes missile-back {
    from {
      background-position: 100% 0;
    }
    to {
      background-position: 0 0;
    }
  }
  .beam.type-ion {
    height: 6px;
    background: repeating-linear-gradient(60deg, var(--c) 0 3px, transparent 3px 7px) !important;
    filter: drop-shadow(0 0 4px var(--c));
  }
  .beam.heavy {
    height: 9px !important;
    background: linear-gradient(90deg, #ffd36e, #fff, #ffd36e) !important;
    box-shadow:
      0 0 24px #ffd36e,
      0 0 50px #ff9a3c !important;
  }
  .float.lane-1 {
    top: 34%;
  }
  .float.lane-2 {
    top: 10%;
  }
  .tone-intercept {
    color: #9ff;
    font-size: 0.85rem;
  }
  .tone-jam {
    color: #c9a8ff;
    font-size: 0.85rem;
  }
  .tone-disable {
    color: #ffb054;
    font-size: 0.9rem;
  }
  .tone-repair {
    color: var(--good);
    font-size: 0.85rem;
  }

  .scan li.unknown .socket,
  .scan .socket {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border: 1px dashed #ffffff40;
    border-radius: 7px;
    color: var(--muted);
    font-size: 0.8rem;
  }

  .grapple {
    position: absolute;
    top: 50%;
    left: calc(8% + 60px);
    right: calc(8% + 60px);
    height: 2px;
    pointer-events: none;
  }
  .grapple i {
    position: absolute;
    top: calc((var(--i) - 2.5) * 7px);
    left: 0;
    width: 100%;
    height: 2px;
    background: repeating-linear-gradient(90deg, #cfd8ee 0 4px, transparent 4px 7px);
    transform-origin: left;
    animation: grapple 0.5s calc(var(--i) * 40ms) ease-out both;
  }
  .grapple-fail i {
    animation:
      grapple 0.4s calc(var(--i) * 30ms) ease-out both,
      snap 0.3s 0.45s ease-in forwards;
  }
  @keyframes grapple {
    from {
      transform: scaleX(0);
    }
  }
  @keyframes snap {
    to {
      transform: scaleX(0.3) rotate(25deg);
      opacity: 0;
    }
  }

  @keyframes blink {
    50% {
      opacity: 0.4;
    }
  }

  .round {
    color: var(--faint);
    font-size: 0.68rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    white-space: nowrap;
  }
  .arena {
    position: relative;
    height: 150px;
    overflow: hidden;
    border-top: 1px solid var(--line);
    border-bottom: 1px solid var(--line);
  }
  .intent {
    position: absolute;
    top: var(--space-2);
    right: 0;
    z-index: 2;
    color: var(--muted);
    font-size: 0.7rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .intent-overcharge {
    color: var(--bad);
  }
  .bars {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-5);
    margin: var(--space-4) 0;
  }
  .side {
    display: grid;
    gap: var(--space-2);
    align-content: start;
  }
  .foe-side {
    text-align: right;
  }
  .who {
    color: var(--faint);
    font-size: 0.62rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }
  .bar {
    position: relative;
    display: block;
    height: 1.1rem;
  }
  .bar::before,
  .bar i {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 2px;
  }
  .bar::before {
    background: var(--line);
  }
  .bar i {
    background: var(--text);
    transform: scaleX(var(--f));
    transform-origin: left;
  }
  .foe-side .bar i {
    transform-origin: right;
  }
  .bar.shield i {
    background: var(--accent);
  }
  .bar b {
    position: absolute;
    top: -2px;
    left: 0;
    font-size: 0.8rem;
    font-weight: 400;
  }
  .foe-side .bar b {
    left: auto;
    right: 0;
  }
  .bar.shield b {
    color: var(--accent);
  }
  .charge {
    display: flex;
    gap: 3px;
  }
  .foe-side .charge {
    justify-content: flex-end;
  }
  .charge i {
    width: 10px;
    height: 3px;
    background: var(--line-strong);
  }
  .charge i.lit {
    background: var(--gold);
  }
  .status {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    min-height: 1rem;
    font-size: 0.72rem;
  }
  .foe-side .status {
    justify-content: flex-end;
  }
  .status em {
    color: var(--bad);
    font-style: normal;
  }
  .status em.plain {
    color: var(--faint);
  }
  .scan,
  .my-weapons {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin: 0 0 var(--space-3);
    padding: 0;
    list-style: none;
  }
  .scan {
    justify-content: flex-end;
  }
  .scan .socket {
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border: 1px dashed var(--line-strong);
    border-radius: 4px;
    color: var(--faint);
    font-size: 0.7rem;
  }
  .my-weapons li {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: 0.78rem;
  }
  .my-weapons li.reloading {
    opacity: 0.4;
  }
  .my-weapons b {
    color: var(--bad);
    font-weight: 400;
  }
  .my-weapons b.up {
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
  .result {
    display: grid;
    justify-items: center;
    gap: var(--space-2);
    padding: var(--space-4) 0 0;
    text-align: center;
  }
  .result strong {
    font-size: 1.1rem;
    font-weight: 600;
  }
  .result.tone-good strong {
    color: var(--good);
  }
  .result.tone-bad strong {
    color: var(--bad);
  }
  .result .gold {
    color: var(--gold);
  }
  .result .loot {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--muted);
  }
  .result button {
    width: 100%;
    margin-top: var(--space-3);
  }
</style>

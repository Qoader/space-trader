<script lang="ts">
  import { untrack } from 'svelte';
  import { Tween } from 'svelte/motion';
  import { cubicOut, backOut } from 'svelte/easing';
  import { fly, scale } from 'svelte/transition';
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
    won: { title: 'Victory!', tone: 'good' },
    routed: { title: 'They fled!', tone: 'good' },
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
    fire: { icon: '✹', text: 'Firing' },
    brace: { icon: '⛨', text: 'Bracing' },
    overcharge: { icon: '⚡', text: 'Charging a broadside!' }
  } as const;
  const statusOf = (side: Battle['you']) => [
    ...(side.jammed ? ['ϟ jammed'] : []),
    ...SUBSYSTEMS.filter((s) => side.disabled[s]).map(
      (s) => `✖ ${SUBSYSTEM_NAMES[s]} ${side.disabled[s]}`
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
  <header class="battle-head">
    <p class="battle-kicker">⚔ Battle · round {battle.round + 1}</p>
    <h2 id="battle-title">{battle.foe.name}</h2>
    <p class="battle-doctrine" title={doctrine.counter}>
      <span aria-hidden="true">{doctrine.icon}</span>
      {doctrine.name}
      {HULLS[battle.foe.look.hull].name.toLowerCase()}
      {#if intel >= 1}<span class="counter-tip">· {doctrine.counter}</span>{/if}
    </p>
  </header>

  <div class="arena" class:won={showResult && battle.outcome === 'won'}>
    <div class="streaks" aria-hidden="true"></div>
    {#if !battle.outcome}
      {#key battle.round}
        <span
          class="intent intent-{intel >= 3 ? battle.intent : 'unknown'}"
          in:scale={{ start: 0.6, duration: 300, easing: backOut }}
          data-testid="foe-intent"
        >
          {#if intel >= 3}
            {INTENTS[battle.intent].icon} {INTENTS[battle.intent].text}
          {:else}
            ? intent unknown
          {/if}
        </span>
      {/key}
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
        {#each statusOf(battle.you) as st (st)}<em in:scale>{st}</em>{/each}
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
        {#each statusOf(battle.them) as st (st)}<em in:scale>{st}</em>{/each}
        <em class="plain">hits you {pct(foeHits)}</em>
      </span>
    </div>
  </div>

  <ul class="scan" aria-label="Radar scan of the foe">
    {#each scan as s (s.slot)}
      <li class:unknown={!s.known} title={s.known && s.module ? moduleName(s.module) : 'Unknown'}>
        {#if s.known && icon(s.module)}
          <ModuleIcon type={s.module!.type} grade={s.module!.grade} size={28} still />
        {:else if s.known}
          <span class="socket">–</span>
        {:else}
          <span class="socket">?</span>
        {/if}
      </li>
    {/each}
    <li class="scan-note">
      📡 {intel === 0
        ? 'Radar too weak to read their loadout'
        : intel === 1
          ? 'Weapons read'
          : 'Full loadout read'}
    </li>
  </ul>

  {#if showResult && battle.outcome}
    {@const result = RESULT[battle.outcome]}
    <div class="result tone-{result.tone}">
      <strong>{result.title}</strong>
      {#if battle.outcome === 'won' && battle.boarded}
        <span class="prize">⚓ Prize taken!</span>
        <span>
          +{Math.round(battle.bounty * BOARDING_BONUS).toLocaleString('en-US')} cr bounty (×{BOARDING_BONUS})
        </span>
      {:else if battle.outcome === 'won'}
        <span>+{battle.bounty.toLocaleString('en-US')} cr bounty</span>
      {:else if battle.outcome === 'routed'}
        <span>+{Math.round(battle.bounty / 2).toLocaleString('en-US')} cr: half the bounty</span>
      {:else if battle.outcome === 'lost'}
        <span>A tug hauled your wreck to safety. Cargo lost.</span>
      {:else}
        <span>You broke away into the dark.</span>
      {/if}
      {#if battle.loot?.resource}
        <span class="loot">
          <span class="gas-dot gas-{RESOURCES[battle.loot.resource].colour}" aria-hidden="true"
          ></span>
          {battle.loot.qty}
          {RESOURCES[battle.loot.resource].name} salvaged
        </span>
      {/if}
      {#if battle.loot?.module}
        <span class="loot loot-module" in:fly={{ y: 10, duration: 400, delay: 300 }}>
          <ModuleIcon type={battle.loot.module.type} grade={battle.loot.module.grade} size={34} />
          {moduleName(battle.loot.module)} salvaged to the hold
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
            {DAMAGE_INFO[w.spec.type].icon}
            {w.ready ? pct(w.chance) : 'reload'}
            {#if fmtEdge(w.edge)}<b
                class:up={w.edge > 1}
                title="Effectiveness against this foe right now"
              >
                {fmtEdge(w.edge)}
              </b>{/if}
          </span>
        </li>
      {/each}
      {#if myWeapons.length === 0}<li class="none">No weapons fitted!</li>{/if}
    </ul>
    {#if aiming}
      <div class="actions called" in:fly={{ y: 8, duration: 200 }}>
        {#each SUBSYSTEMS as sub (sub)}
          <button disabled={busy} onclick={() => controller.battleAction('target', sub)}>
            <span class="icon" aria-hidden="true">
              {sub === 'weapons' ? '✹' : sub === 'shields' ? '⛨' : '➶'}
            </span>
            Hit their {sub}
            <small>
              {sub === 'weapons'
                ? 'they cannot fire'
                : sub === 'shields'
                  ? 'shields drop'
                  : 'no dodge, no escape'} · 2 rounds
            </small>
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
          <span class="icon" aria-hidden="true">✹</span> Fire
          <small>⚔ {stats.attack + battle.boost.attack} · {pct(volleyChance)}</small>
        </button>
        <button disabled={busy} onclick={() => controller.battleAction('brace')}>
          <span class="icon" aria-hidden="true">⛨</span> Brace
          <small>½ damage · +shield · +2⚡</small>
        </button>
        <button
          class="overcharge"
          class:ready={battle.you.charge >= MAX_CHARGE && !jammed}
          disabled={busy || jammed || battle.you.charge < MAX_CHARGE}
          onclick={() => controller.battleAction('overcharge')}
        >
          <span class="icon" aria-hidden="true">⚡</span> Overcharge
          <small>×{(OVERCHARGE + stats.overcharge).toFixed(1)} · pierces shields</small>
        </button>
        <button class="danger" disabled={busy} onclick={() => controller.battleAction('flee')}>
          <span class="icon" aria-hidden="true">➶</span> Flee
          <small>{battle.you.disabled.engine ? 'engine down' : pct(battle.escape)}</small>
        </button>
        {#if canBoard(battle)}
          <button
            class="board"
            disabled={busy}
            onclick={() => controller.battleAction('board')}
            in:scale={{ start: 0.7, duration: 360, easing: backOut }}
          >
            <span class="icon" aria-hidden="true">⚓</span> Board them
            <small>
              {pct(boardingChance(battle))} · take their best module · ×{BOARDING_BONUS} bounty
            </small>
          </button>
        {/if}
        {#if stats.calledShots}
          <button class="called-shot" disabled={busy || jammed} onclick={() => (aiming = true)}>
            <span class="icon" aria-hidden="true">◎</span> Called shot
            <small>aim at a subsystem · −15% aim</small>
          </button>
        {/if}
      </div>
    {/if}
  {/if}
</dialog>

<style>
  .battle {
    width: min(94vw, 26rem);
    padding: 0.9rem;
    border: 1px solid #ff7a8a88;
    border-radius: 1rem;
    color: var(--text);
    background: radial-gradient(circle at 50% 0%, #3a1020cc, transparent 60%), #0b1022;
    box-shadow:
      0 10px 60px #000c,
      0 0 40px #ff5a6a33;
  }
  .battle[open] {
    animation: battle-in 0.45s var(--ease-spring);
  }
  .battle::backdrop {
    background: radial-gradient(circle, #20000888, #000c);
  }
  @keyframes battle-in {
    from {
      transform: scale(0.85) rotate(-2deg);
      opacity: 0;
    }
  }
  .battle-head {
    text-align: center;
  }
  .battle-kicker {
    margin: 0;
    color: var(--bad);
    font-size: 0.68rem;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .battle-head h2 {
    margin: 0.1rem 0 0.5rem;
    font-size: 1.15rem;
  }
  .arena {
    position: relative;
    height: 150px;
    border-radius: 0.8rem;
    overflow: hidden;
    background: radial-gradient(ellipse at 50% 120%, #1b2850, transparent 70%), #050812;
    box-shadow: inset 0 0 30px #000;
  }
  .arena.won {
    animation: arena-flash 0.6s ease-out;
  }
  @keyframes arena-flash {
    20% {
      background-color: #ffd36e55;
    }
  }
  .streaks {
    position: absolute;
    inset: 0;
    background-image:
      radial-gradient(1px 1px at 10% 20%, #fff8, transparent),
      radial-gradient(1px 1px at 30% 70%, #fff6, transparent),
      radial-gradient(1px 1px at 55% 35%, #fff8, transparent),
      radial-gradient(1px 1px at 80% 80%, #fff6, transparent),
      radial-gradient(1px 1px at 90% 15%, #fff8, transparent);
    background-size: 120px 80px;
    animation: drift 6s linear infinite;
  }
  @keyframes drift {
    to {
      background-position: -120px 0;
    }
  }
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
  .bars {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.6rem;
    margin: 0.6rem 0;
  }
  .side {
    display: grid;
    gap: 0.25rem;
  }
  .who {
    color: var(--muted);
    font-size: 0.65rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }
  .foe-side {
    text-align: right;
  }
  .bar {
    position: relative;
    display: block;
    height: 14px;
    border-radius: 4px;
    background: #ffffff12;
    overflow: hidden;
  }
  .bar i {
    position: absolute;
    inset: 0;
    transform: scaleX(var(--f));
    transform-origin: left;
  }
  .foe-side .bar i {
    transform-origin: right;
  }
  .bar.hull i {
    background: linear-gradient(90deg, #d8434e, #ff7a8a);
  }
  .bar.shield {
    height: 8px;
  }
  .bar.shield i {
    background: linear-gradient(90deg, #2b7fd8, #8fd8ff);
  }
  .bar b {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    padding: 0 0.35rem;
    font-size: 0.65rem;
    text-shadow: 0 1px 2px #000;
  }
  .foe-side .bar b {
    justify-content: flex-end;
  }
  .bar.shield b {
    display: none;
  }
  .charge {
    display: flex;
    gap: 4px;
  }
  .charge i {
    width: 16px;
    height: 6px;
    border-radius: 2px;
    background: #ffffff18;
    transition: background 0.3s;
  }
  .charge i.lit {
    background: var(--gold);
    box-shadow: 0 0 8px var(--gold);
  }
  .foe-attack {
    color: var(--muted);
    font-size: 0.68rem;
  }
  .actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.45rem;
  }
  .actions button {
    display: grid;
    justify-items: center;
    gap: 0.1rem;
    padding: 0.5rem 0.3rem;
    font-weight: 700;
  }
  .actions small {
    color: var(--muted);
    font-size: 0.62rem;
    font-weight: 400;
  }
  .actions .icon {
    font-size: 1.1rem;
  }
  .overcharge.ready {
    border-color: var(--gold);
    color: var(--gold);
    box-shadow: 0 0 14px #ffd36e66;
    animation: ready 1s ease-in-out infinite;
  }
  @keyframes ready {
    50% {
      box-shadow: 0 0 24px #ffd36eaa;
    }
  }
  .result {
    display: grid;
    justify-items: center;
    gap: 0.3rem;
    padding: 0.4rem 0 0;
    text-align: center;
    animation: result-in 0.5s var(--ease-spring);
  }
  .result strong {
    font-size: 1.6rem;
    letter-spacing: 0.04em;
  }
  .result.tone-good strong {
    color: var(--gold);
    text-shadow: 0 0 18px #ffd36e88;
  }
  .result.tone-bad strong {
    color: var(--bad);
  }
  .result .loot {
    color: var(--good);
  }
  .result button {
    margin-top: 0.3rem;
    min-width: 10rem;
  }
  @keyframes result-in {
    from {
      transform: scale(0.7);
      opacity: 0;
    }
  }
  .battle-doctrine {
    margin: -0.35rem 0 0.45rem;
    color: var(--muted);
    font-size: 0.7rem;
  }
  .counter-tip {
    color: #ffd36ecc;
  }
  .intent {
    position: absolute;
    top: 6px;
    right: 8px;
    z-index: 2;
    padding: 0.12rem 0.5rem;
    border-radius: 99px;
    background: #000a;
    border: 1px solid #ffffff33;
    font-size: 0.66rem;
    font-weight: 700;
  }
  .intent-overcharge {
    border-color: var(--gold);
    color: var(--gold);
    animation: ready 0.8s ease-in-out infinite;
  }
  .intent-brace {
    border-color: #58c4ff;
    color: #8fd8ff;
  }
  .intent-unknown {
    color: var(--muted);
    font-weight: 400;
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
  .status {
    display: flex;
    flex-wrap: wrap;
    gap: 0.2rem;
    min-height: 0.9rem;
  }
  .foe-side .status {
    justify-content: flex-end;
  }
  .status em {
    padding: 0 0.35rem;
    border-radius: 99px;
    background: #b58cff2a;
    color: #d8c4ff;
    font-size: 0.62rem;
    font-style: normal;
  }
  .status em.plain {
    background: none;
    color: var(--muted);
  }
  .foe-charge {
    justify-content: flex-end;
  }
  .scan {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    align-items: center;
    margin: 0 0 0.5rem;
    padding: 0.3rem;
    border-radius: 0.5rem;
    background: #ffffff08;
    list-style: none;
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
  .scan li.unknown .socket {
    animation: blink 1.6s ease-in-out infinite;
  }
  .scan-note {
    margin-left: auto;
    color: var(--muted);
    font-size: 0.64rem;
  }
  .my-weapons {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    margin: 0 0 0.45rem;
    padding: 0;
    list-style: none;
  }
  .my-weapons li {
    display: flex;
    gap: 0.25rem;
    align-items: center;
    padding: 0.1rem 0.4rem 0.1rem 0.15rem;
    border: 1px solid color-mix(in srgb, var(--c) 55%, transparent);
    border-radius: 99px;
    font-size: 0.68rem;
    transition: opacity 0.3s;
  }
  .my-weapons li.reloading {
    opacity: 0.45;
  }
  .my-weapons b {
    color: var(--bad);
  }
  .my-weapons b.up {
    color: var(--good);
  }
  .actions .called-shot {
    grid-column: span 2;
    border-color: #ffd36e88;
  }
  .actions.called button:last-child {
    grid-column: span 2;
  }
  .actions .board {
    grid-column: span 2;
    border-color: #5fd38d;
    color: #a9f0c4;
    box-shadow: 0 0 16px #5fd38d55;
    animation: ready 1.1s ease-in-out infinite;
  }
  .prize {
    color: var(--gold);
    font-weight: 800;
    letter-spacing: 0.06em;
    animation: result-in 0.5s var(--ease-spring);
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
  .loot-module {
    display: flex;
    gap: 0.4rem;
    align-items: center;
  }
  @keyframes blink {
    50% {
      opacity: 0.4;
    }
  }
</style>

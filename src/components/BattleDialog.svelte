<script lang="ts">
  import { untrack } from 'svelte';
  import { Tween } from 'svelte/motion';
  import { cubicOut } from 'svelte/easing';
  import type { GameController } from '../app/gameController';
  import { aimAt, dodgeAt, MAX_CHARGE, OVERCHARGE, type Battle } from '../domain/travel/combat';
  import { RESOURCES } from '../domain/economy/resources';
  import type { Ship, ShipStats } from '../domain/ship/ship';
  import ShipPreview from './ShipPreview.svelte';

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

  /** Each round plays back over this long; actions wait for it. */
  const STEP_MS = 520;
  const pct = (p: number) => `${Math.round(p * 100)}%`;

  // Bars roll to their new values in step with the shots that changed them.
  const foeHull = new Tween(
    untrack(() => battle.foe.hull),
    { duration: 420, easing: cubicOut }
  );
  const foeShield = new Tween(
    untrack(() => battle.foe.shield),
    { duration: 420, easing: cubicOut }
  );
  const myHull = new Tween(
    untrack(() => ship.hull),
    { duration: 420, easing: cubicOut }
  );
  const myShield = new Tween(
    untrack(() => battle.shield),
    { duration: 420, easing: cubicOut }
  );

  type Beam = { key: number; from: 'you' | 'foe'; heavy: boolean; hit: boolean };
  type Float = { key: number; side: 'you' | 'foe'; text: string; tone: string };
  let beams = $state<Beam[]>([]);
  let floats = $state<Float[]>([]);
  let shake = $state<'you' | 'foe' | null>(null);
  let flare = $state<'you' | 'foe' | null>(null);
  let fleeing = $state<'you' | 'foe' | null>(null);
  let busy = $state(false);
  let showResult = $state(untrack(() => battle.outcome !== null));
  let seenRound = untrack(() => battle.round);
  let key = 0;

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
    const f = { key: ++key, side, text, tone };
    floats = [...floats, f];
    later(1300, () => (floats = floats.filter((x) => x.key !== f.key)));
  }

  // A new round: play its events one after another, then roll the bars and maybe show the result.
  $effect(() => {
    const { round, events, outcome, foe, shield } = battle;
    const hull = ship.hull;
    if (round === seenRound) return;
    seenRound = round;
    untrack(() => {
      busy = true;
      events.forEach((event, i) => {
        later(i * STEP_MS, () => {
          if (event.kind === 'hit' || event.kind === 'miss') {
            const from = event.who;
            const target = from === 'you' ? 'foe' : 'you';
            const heavy = event.kind === 'hit' && event.heavy;
            const beam = { key: ++key, from, heavy, hit: event.kind === 'hit' };
            beams = [...beams, beam];
            later(500, () => (beams = beams.filter((b) => b.key !== beam.key)));
            play(heavy ? 'blast' : 'laser', heavy ? 2 : 1);
            later(180, () => {
              if (event.kind === 'miss') return float(target, 'miss', 'miss');
              if (event.shield > 0) {
                play('shield');
                pulse(target, 'flare');
                float(target, `−${event.shield} ⛨`, 'shield');
              }
              if (event.damage > 0) {
                pulse(target, 'shake');
                later(event.shield > 0 ? 160 : 0, () =>
                  float(target, `−${event.damage}${heavy ? '!' : ''}`, heavy ? 'heavy' : 'hull')
                );
              }
              if (target === 'foe') {
                foeHull.target = foe.hull;
                foeShield.target = foe.shield;
              } else {
                myHull.target = hull;
                myShield.target = shield;
              }
            });
          } else if (event.kind === 'brace') {
            play('shield');
            pulse('you', 'flare');
            myShield.target = shield;
            if (event.shield > 0) float('you', `+${event.shield} ⛨`, 'shield');
            float('you', '+2 ⚡', 'charge');
          } else if (event.kind === 'flee') {
            if (event.ok) fleeing = event.who;
            else float('you', 'no escape!', 'miss');
          }
        });
      });
      later(events.length * STEP_MS + 150, () => {
        foeHull.target = foe.hull;
        foeShield.target = foe.shield;
        myHull.target = hull;
        myShield.target = shield;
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
  const aim = $derived(aimAt(ship.parts.sensors));
  const foeAim = $derived(0.78 - dodgeAt(ship.parts.engine));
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
  </header>

  <div class="arena" class:won={showResult && battle.outcome === 'won'}>
    <div class="streaks" aria-hidden="true"></div>
    <div
      class="combatant you"
      class:shake={shake === 'you'}
      class:gone={fleeing === 'you'}
      class:dead={showResult && battle.outcome === 'lost'}
    >
      <span
        class="bubble"
        class:flare={flare === 'you'}
        style:--s={myShield.current / battle.maxShield}
      ></span>
      <div class="hull-art"><ShipPreview look={ship.look} size={78} thrust /></div>
    </div>
    <div
      class="combatant foe"
      class:shake={shake === 'foe'}
      class:gone={fleeing === 'foe'}
      class:dead={battle.outcome === 'won' && showResult}
      class:smoking={foePct < 0.35}
    >
      <span
        class="bubble"
        class:flare={flare === 'foe'}
        style:--s={battle.foe.maxShield ? foeShield.current / battle.foe.maxShield : 0}
      ></span>
      <div class="hull-art"><ShipPreview look={battle.foe.look} size={78} thrust /></div>
    </div>
    {#each beams as beam (beam.key)}
      <span class="beam from-{beam.from}" class:heavy={beam.heavy} class:miss={!beam.hit}></span>
    {/each}
    {#each floats as f (f.key)}
      <span class="float side-{f.side} tone-{f.tone}">{f.text}</span>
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
        <i style:--f={myShield.current / battle.maxShield}></i>
        <b>{Math.round(myShield.current)}</b>
      </span>
      <span class="charge" aria-label="Charge {battle.charge} of {MAX_CHARGE}">
        {#each Array.from({ length: MAX_CHARGE }, (_, i) => i) as i (i)}
          <i class:lit={i < battle.charge}></i>
        {/each}
      </span>
    </div>
    <div class="side foe-side">
      <span class="who">Foe</span>
      <span class="bar hull" title="Hull">
        <i style:--f={foeHull.current / battle.foe.maxHull}></i>
        <b data-testid="foe-hull">{Math.round(foeHull.current)}</b>
      </span>
      <span class="bar shield" title="Shield">
        <i style:--f={battle.foe.maxShield ? foeShield.current / battle.foe.maxShield : 0}></i>
        <b>{Math.round(foeShield.current)}</b>
      </span>
      <span class="foe-attack">⚔ {battle.foe.attack} · hits {pct(foeAim)}</span>
    </div>
  </div>

  {#if showResult && battle.outcome}
    {@const result = RESULT[battle.outcome]}
    <div class="result tone-{result.tone}">
      <strong>{result.title}</strong>
      {#if battle.outcome === 'won'}
        <span>+{battle.bounty.toLocaleString('en-US')} cr bounty</span>
      {:else if battle.outcome === 'routed'}
        <span>+{Math.round(battle.bounty / 2).toLocaleString('en-US')} cr: half the bounty</span>
      {:else if battle.outcome === 'lost'}
        <span>A tug hauled your wreck to safety. Cargo lost.</span>
      {:else}
        <span>You broke away into the dark.</span>
      {/if}
      {#if battle.loot}
        <span class="loot">
          <span class="gas-dot gas-{RESOURCES[battle.loot.resource].colour}" aria-hidden="true"
          ></span>
          {battle.loot.qty}
          {RESOURCES[battle.loot.resource].name} salvaged
        </span>
      {/if}
      <button class="primary" onclick={() => controller.closeBattle()}>Continue</button>
    </div>
  {:else}
    <div class="actions">
      <button class="primary" disabled={busy} onclick={() => controller.battleAction('fire')}>
        <span class="icon" aria-hidden="true">✹</span> Fire
        <small>⚔ {stats.attack} · {pct(aim)}</small>
      </button>
      <button disabled={busy} onclick={() => controller.battleAction('brace')}>
        <span class="icon" aria-hidden="true">⛨</span> Brace
        <small>½ damage · +shield · +2⚡</small>
      </button>
      <button
        class="overcharge"
        class:ready={battle.charge >= MAX_CHARGE}
        disabled={busy || battle.charge < MAX_CHARGE}
        onclick={() => controller.battleAction('overcharge')}
      >
        <span class="icon" aria-hidden="true">⚡</span> Overcharge
        <small>×{OVERCHARGE} · pierces shields</small>
      </button>
      <button class="danger" disabled={busy} onclick={() => controller.battleAction('flee')}>
        <span class="icon" aria-hidden="true">➶</span> Flee
        <small>{pct(battle.escape)}</small>
      </button>
    </div>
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
</style>

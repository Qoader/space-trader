<script lang="ts">
  import type { Battle } from '../../domain/travel/combat';
  import type { ShipLook } from '../../domain/ship/appearance';
  import { DAMAGE_INFO } from '../../domain/ship/modules';
  import ShipPreview from '../ShipPreview.svelte';
  import type { BattlePlayback } from './playback.svelte';

  /** The two ships facing each other, and the round's shots playing between them. */
  let {
    battle,
    look,
    playback,
    showResult,
    intel,
    myShield,
    foeShield,
    foeHull
  }: {
    battle: Battle;
    look: ShipLook;
    playback: BattlePlayback;
    showResult: boolean;
    intel: number;
    /** Shields and the foe's hull as the bars show them, 0 to 1. */
    myShield: number;
    foeShield: number;
    foeHull: number;
  } = $props();

  const INTENTS = { fire: 'Firing', brace: 'Bracing', overcharge: 'Charging' } as const;
  const won = $derived(showResult && battle.outcome === 'won');
</script>

<div class="arena" class:won>
  {#if !battle.outcome && intel >= 3}
    <span class="intent intent-{battle.intent}" data-testid="foe-intent">
      {INTENTS[battle.intent]}
    </span>
  {/if}
  <div
    class="combatant you"
    class:shake={playback.shake === 'you'}
    class:gone={playback.fleeing === 'you'}
    class:dead={showResult && battle.outcome === 'lost'}
    class:jammed={battle.you.jammed > 0}
  >
    <span class="bubble" class:flare={playback.flare === 'you'} style:--s={myShield}></span>
    <div class="hull-art"><ShipPreview {look} size={78} thrust /></div>
  </div>
  <div
    class="combatant foe"
    class:shake={playback.shake === 'foe'}
    class:gone={playback.fleeing === 'foe'}
    class:dead={won}
    class:smoking={foeHull < 0.35}
    class:jammed={battle.them.jammed > 0 || !!battle.them.disabled.weapons}
    class:charging={intel >= 3 && battle.intent === 'overcharge' && !battle.outcome}
  >
    <span class="bubble" class:flare={playback.flare === 'foe'} style:--s={foeShield}></span>
    <div class="hull-art"><ShipPreview look={battle.foe.look} size={78} thrust /></div>
  </div>
  {#if playback.grapple}
    <span class="grapple grapple-{playback.grapple}" aria-hidden="true">
      {#each Array.from({ length: 6 }, (_, i) => i) as i (i)}<i style:--i={i}></i>{/each}
    </span>
  {/if}
  {#each playback.beams as beam (beam.key)}
    <span
      class="beam from-{beam.from} type-{beam.type} lane-{beam.lane}"
      class:heavy={beam.heavy}
      class:miss={!beam.hit}
      style:--c={DAMAGE_INFO[beam.type].color}
    ></span>
  {/each}
  {#each playback.floats as f (f.key)}
    <span class="float side-{f.side} tone-{f.tone} lane-{f.lane}">{f.text}</span>
  {/each}
  {#if won}
    <span class="explosion" aria-hidden="true">
      {#each Array.from({ length: 12 }, (_, i) => i) as i (i)}
        <i style:--a="{i * 30}deg" style:--d="{40 + (i % 3) * 18}px"></i>
      {/each}
    </span>
  {/if}
</div>

<style>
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

  /* The ships. */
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

  /* Shots, coloured by damage type (--c); a heavy hit outshines its type. */
  .beam {
    position: absolute;
    top: 50%;
    left: calc(8% + 70px);
    right: calc(8% + 70px);
    height: 3px;
    margin-top: -1.5px;
    border-radius: 3px;
    background: linear-gradient(90deg, transparent, var(--c), #fff);
    box-shadow: 0 0 10px var(--c);
    transform-origin: left;
    animation: beam 0.45s ease-out forwards;
  }
  .beam.from-foe {
    transform-origin: right;
    background: linear-gradient(270deg, transparent, var(--c), #fff);
  }
  .beam.miss {
    rotate: -6deg;
    opacity: 0.6;
  }
  .beam.from-foe.miss {
    rotate: 6deg;
  }
  .beam.lane-1 {
    translate: 0 -12px;
  }
  .beam.lane-2 {
    translate: 0 12px;
  }
  .beam.type-kinetic {
    height: 2px;
    background: repeating-linear-gradient(90deg, var(--c) 0 6px, transparent 6px 14px);
    animation-duration: 0.25s;
  }
  .beam.type-explosive {
    height: 6px;
    border-radius: 6px;
    background: radial-gradient(circle at 100% 50%, #fff 0 3px, var(--c) 4px, transparent 70%)
      no-repeat;
    background-size: 30px 100%;
    animation: missile 0.55s ease-in forwards;
  }
  .beam.type-explosive.from-foe {
    background-position: 100% 0;
    animation-name: missile-back;
  }
  .beam.type-ion {
    height: 6px;
    background: repeating-linear-gradient(60deg, var(--c) 0 3px, transparent 3px 7px);
    filter: drop-shadow(0 0 4px var(--c));
  }
  .beam.heavy {
    height: 9px;
    margin-top: -4.5px;
    background: linear-gradient(90deg, #ffd36e, #fff, #ffd36e);
    box-shadow:
      0 0 24px #ffd36e,
      0 0 50px #ff9a3c;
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

  /* Figures floating up from a ship. */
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
  .float.lane-1 {
    top: 34%;
  }
  .float.lane-2 {
    top: 10%;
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
</style>

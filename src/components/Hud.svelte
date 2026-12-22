<script lang="ts">
  import { Tween } from 'svelte/motion';
  import { cubicOut } from 'svelte/easing';
  import type { GameController } from '../app/gameController';
  import type { GameSnapshot } from '../app/snapshot';
  import { RESOURCES } from '../domain/economy/resources';
  import { cargoOf, holdUsed } from '../domain/ship/ship';
  import CareerPanel from './CareerPanel.svelte';

  let {
    snapshot,
    controller,
    onNewGalaxy,
    muted,
    onToggleMute,
    onOpenShip
  }: {
    snapshot: GameSnapshot;
    controller: GameController;
    onNewGalaxy: () => void;
    muted: boolean;
    onToggleMute: () => void;
    onOpenShip: () => void;
  } = $props();

  const pct = (value: number, max: number) => Math.round((value / max) * 100);
  let careerOpen = $state(false);
  let legendOpen = $state(false);
  /** The political era whose news the captain has read in the career panel. */
  let newsRead = $state(0);
  const unreadNews = $derived(snapshot.news.era > newsRead && snapshot.news.items.length > 0);

  // The shown credits roll toward the real figure; the test id carries the exact value.
  const shownCredits = new Tween(0, { duration: 650, easing: cubicOut });
  let creditsPulse = $state<'up' | 'down' | null>(null);
  let lastCredits: number | null = null;
  let pulseTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const credits = snapshot.ship.credits;
    if (lastCredits === null) shownCredits.set(credits, { duration: 0 });
    else if (credits !== lastCredits) {
      shownCredits.target = credits;
      creditsPulse = credits > lastCredits ? 'up' : 'down';
      clearTimeout(pulseTimer);
      pulseTimer = setTimeout(() => (creditsPulse = null), 700);
    }
    lastCredits = credits;
  });

  let hullHit = $state(false);
  let lastHull: number | null = null;
  $effect(() => {
    const hull = snapshot.ship.hull;
    if (lastHull !== null && hull < lastHull) {
      hullHit = false;
      requestAnimationFrame(() => (hullHit = true));
      setTimeout(() => (hullHit = false), 800);
    }
    lastHull = hull;
  });

  const cargo = $derived(holdUsed(snapshot.ship));
  /** Spare modules some slot could take: the ship button shows a dot. */
  const spares = $derived(snapshot.ship.stored.length);
  const cargoFull = $derived(cargo >= snapshot.stats.cargoCapacity);
  const hullPct = $derived(pct(snapshot.ship.hull, snapshot.stats.maxHull));
  /** The goal nearest completion glows, to pull the eye to it. */
  const hottest = $derived(
    snapshot.career.goals.reduce((best, g) => (g.fraction > best.fraction ? g : best))
  );
</script>

<header class="hud-top">
  <div class="title-row">
    <h1 data-testid="system-name">{snapshot.system.name}</h1>
    {#if snapshot.faction}
      {@const faction = snapshot.faction}
      {#key faction.id + faction.standing.id}
        <button
          class="faction-chip standing-{faction.standing.id}"
          style:--faction={faction.color}
          aria-label="{faction.name}: {faction.standing.name}"
          title="{faction.ethosName} · {faction.likes}"
          onclick={() => (careerOpen = true)}
        >
          <span class="faction-flag" aria-hidden="true">{faction.ethosIcon}</span>
          <span class="faction-name">{faction.name}</span>
          {#if faction.standing.id === 'allied'}<span
              class="escort-shield"
              title="Allied: escorts keep pirates away"
            >
              🛡
            </span>{/if}
          <span class="faction-standing" data-testid="standing">
            {faction.standing.name}
          </span>
          <span class="faction-bar" aria-hidden="true">
            <span style:--fill={faction.fraction}></span>
          </span>
        </button>
      {/key}
    {:else}
      {#key snapshot.space.kind}
        <span
          class="space-chip space-{snapshot.space.kind}"
          data-testid="space"
          title="Pirates stop about {Math.round(
            snapshot.space.piracy * 100
          )}% of loaded arrivals here"
        >
          <span class="space-icon" aria-hidden="true">
            {snapshot.space.kind === 'independent'
              ? '☠'
              : snapshot.space.kind === 'void'
                ? '◌'
                : '⚑'}
          </span>
          <span class="space-name">{snapshot.space.label}</span>
          <span class="space-risk">
            {snapshot.space.kind === 'independent' ? 'Pirate haven' : 'No patrols'}
          </span>
        </span>
      {/key}
    {/if}
    <span class="seed">Galaxy <span data-testid="seed">{snapshot.seed}</span></span>
    <button
      class="mute"
      aria-label={muted ? 'Unmute sound' : 'Mute sound'}
      aria-pressed={muted}
      onclick={onToggleMute}
    >
      {muted ? '🔇' : '🔊'}
    </button>
  </div>
  <dl class="gauges">
    <div class:pulse-up={creditsPulse === 'up'} class:pulse-down={creditsPulse === 'down'}>
      <dt>Credits</dt>
      <dd>
        <span class="sr-only" data-testid="credits">{snapshot.ship.credits}</span>
        <span aria-hidden="true">{Math.round(shownCredits.current).toLocaleString('en-US')}</span>
        {#if snapshot.income > 0}
          <small class="income" title="Dividends per jump">+{snapshot.income}/j</small>
        {/if}
        {#if snapshot.wages > 0}
          <small class="income wages" title="Crew wages per jump">−{snapshot.wages}/j</small>
        {/if}
      </dd>
    </div>
    <div class:warn={hullPct < 50} class:pulse-down={hullHit}>
      <dt>Hull</dt>
      <dd data-testid="hull">{hullPct}%</dd>
    </div>
    <div class="ship-cell" class:full={cargoFull}>
      <button class="ship-badge" aria-label="Ship and cargo" onclick={onOpenShip}>
        <span class="label"><span aria-hidden="true">⚙</span> Ship</span>
        {#if spares > 0}<span class="spare-dot" aria-hidden="true">{spares}</span>{/if}
        <span class="value" data-testid="cargo">{cargo}/{snapshot.stats.cargoCapacity}</span>
      </button>
    </div>
    <div class="career-cell">
      <button
        class="career-badge"
        aria-label="Career"
        onclick={() => {
          careerOpen = true;
          newsRead = snapshot.news.era;
        }}
      >
        <span class="label"><span aria-hidden="true">★</span> Career</span>
        {#if unreadNews}<span class="news-dot" aria-hidden="true">⚑</span>{/if}
        <span class="value">
          {snapshot.achievements.filter((a) => a.done).length}/{snapshot.achievements.length}
        </span>
      </button>
    </div>
  </dl>
  <ul class="goals" aria-label="Goals">
    {#each snapshot.career.goals as goal (goal.track)}
      <li
        class="goal goal-{goal.track}"
        class:hot={goal === hottest && goal.fraction >= 0.5}
        title="{goal.title} · {goal.reward} cr"
      >
        {#key goal.level}
          <span class="goal-inner">
            <span class="goal-icon" aria-hidden="true">{goal.icon}</span>
            <span class="goal-text">{goal.title}</span>
            <span class="goal-bar" aria-hidden="true">
              <span style:--fill={goal.fraction}></span>
            </span>
          </span>
        {/key}
      </li>
    {/each}
  </ul>
  {#if snapshot.hint}
    {#key snapshot.hint.text}
      <p class="hint-chip">
        <span class="hint-icon" aria-hidden="true">{snapshot.hint.icon}</span>
        {snapshot.hint.text}
      </p>
    {/key}
  {/if}
  {#if snapshot.caches.length > 0 && snapshot.view === 'system'}
    {#key snapshot.caches.length}
      <p class="cache-chip">
        <span aria-hidden="true">✧</span>
        {snapshot.caches.length} salvage {snapshot.caches.length === 1 ? 'cache' : 'caches'} here: fly
        to the sparkle
      </p>
    {/key}
  {/if}
  {#if snapshot.bounties.length > 0}
    <ul class="contract-chips" aria-label="Bounties">
      {#each snapshot.bounties as bounty (bounty.id)}
        <li
          class="contract-chip bounty-chip"
          class:here={bounty.here}
          class:urgent={bounty.jumpsLeft <= 1}
        >
          <span aria-hidden="true">☠</span>
          <span class="chip-text">
            {bounty.target} → {bounty.here ? 'here!' : bounty.systemName}
          </span>
          <span class="chip-left">{bounty.jumpsLeft}j</span>
        </li>
      {/each}
    </ul>
  {/if}
  {#if snapshot.contracts.length > 0}
    <ul class="contract-chips" aria-label="Contracts">
      {#each snapshot.contracts as contract (contract.id)}
        {@const info = RESOURCES[contract.resource]}
        {@const aboard = cargoOf(snapshot.ship, contract.resource) >= contract.qty}
        <li
          class="contract-chip"
          class:here={contract.here}
          class:urgent={contract.jumpsLeft <= 1}
          class:ready={aboard}
        >
          <span class="gas-dot gas-{info.colour}" aria-hidden="true"></span>
          <span class="chip-text">
            {#if contract.rush}⚡{/if}{contract.qty}× T{info.tier} → {contract.here
              ? 'here!'
              : contract.toName}
          </span>
          <span class="chip-left">
            {contract.jumpsLeft === 0 ? 'last stop' : `${contract.jumpsLeft}j`}
          </span>
        </li>
      {/each}
    </ul>
  {/if}
</header>

<nav class="hud-bottom" aria-label="Ship controls">
  {#if snapshot.view === 'system' && snapshot.warping}
    <p class="warp-note" role="status">Crossing the event horizon…</p>
  {:else if snapshot.view === 'system'}
    {#if snapshot.site?.kind === 'outpost' && !snapshot.docked}
      {@const o = snapshot.site.outpost}
      {@const info = RESOURCES[o.resource]}
      <div class="outpost-panel" aria-label="Your outpost">
        <span class="outpost-badge" aria-hidden="true">⚒</span>
        <span class="outpost-info">
          <strong>
            Outpost · level {o.level}{#if o.untapped}<span
                class="untapped"
                title="No man's land: untapped fields refine half as much again"
              >
                ✦ untapped
              </span>{/if}
          </strong>
          <small>
            <span class="gas-dot gas-{info.colour}" aria-hidden="true"></span>
            {info.name} · +{o.output}/jump
          </small>
          <span class="outpost-store" aria-label="{o.stored} of {o.storage} stored">
            <span style:--fill={o.stored / o.storage}></span>
          </span>
        </span>
        <span class="outpost-actions">
          <button
            class="primary"
            disabled={o.stored === 0}
            onclick={() => controller.collectOutpost()}
          >
            Collect {o.stored}
          </button>
          {#if o.upgrade !== null}
            <button
              disabled={snapshot.ship.credits < o.upgrade}
              onclick={() => controller.upgradeOutpost()}
            >
              Upgrade · {o.upgrade.toLocaleString('en-US')}
            </button>
          {/if}
        </span>
      </div>
    {:else if snapshot.site?.kind === 'free' && !snapshot.docked}
      <button
        class="build-button"
        disabled={snapshot.ship.credits < snapshot.site.cost}
        onclick={() => controller.buildOutpost()}
      >
        ⚒ Build outpost · {snapshot.site.cost.toLocaleString('en-US')} cr
        {#if snapshot.site.untapped}<small class="untapped">✦ untapped fields +50%</small>{/if}
      </button>
    {/if}
    {#if snapshot.blackHole}
      <button class="primary dive-button" onclick={() => controller.diveBlackHole()}>
        <span class="dive-swirl" aria-hidden="true"></span> Dive into the black hole
        <small class="dive-twin">
          {snapshot.blackHole.twinName ?? 'Unknown twin'} · {snapshot.blackHole.distance.toLocaleString(
            'en-US'
          )} ly
        </small>
      </button>
    {/if}
    {#if snapshot.orbiting?.civilization && snapshot.faction && snapshot.faction.amnesty !== null && !snapshot.docked}
      <button
        class="primary danger amnesty-button"
        disabled={snapshot.ship.credits < snapshot.faction.amnesty}
        onclick={() => controller.payAmnesty()}
      >
        ⚖ Banned · pay amnesty {snapshot.faction.amnesty.toLocaleString('en-US')} cr
      </button>
    {:else if (snapshot.orbiting?.civilization || snapshot.orbiting?.refinery) && !snapshot.docked}
      <button class="primary dock-button" onclick={() => controller.dock()}>
        Dock at {snapshot.orbiting.name}
      </button>
    {/if}
  {:else}
    <button onclick={() => controller.showSystem()} disabled={snapshot.jumpingTo !== null}>
      Back to system
    </button>
    <button onclick={onNewGalaxy} disabled={snapshot.jumpingTo !== null}>New galaxy</button>
    <button
      class="legend-button"
      aria-label="Map legend"
      aria-expanded={legendOpen}
      onclick={() => (legendOpen = !legendOpen)}
    >
      ?
    </button>
    {#if legendOpen}
      <ul class="map-legend" aria-label="Map legend">
        <li><i class="lg-territory"></i>Charted territory</li>
        <li><i class="lg-rumour"></i>Rumoured realm</li>
        <li><i class="lg-glyph lg-capital">♛</i>Capital</li>
        <li><i class="lg-ring"></i>Faction world</li>
        <li><i class="lg-ring lg-independent"></i>Independent · pirates</li>
        <li><i class="lg-glyph lg-void">◌</i>Unmarked: no man's land</li>
        <li><i class="lg-glyph lg-refinery">◆</i>Refinery</li>
        <li><i class="lg-glyph lg-anomaly">✦</i>Anomaly</li>
        <li><i class="lg-glyph lg-outpost">■</i>Your outpost</li>
      </ul>
    {/if}
  {/if}
</nav>

{#if careerOpen}
  <CareerPanel
    career={snapshot.career}
    seed={snapshot.seed}
    holdings={snapshot.holdings}
    factions={snapshot.factions}
    news={snapshot.news}
    crew={snapshot.crew}
    outposts={snapshot.outposts}
    wages={snapshot.wages}
    income={snapshot.income}
    achievements={snapshot.achievements}
    onClose={() => (careerOpen = false)}
  />
{/if}

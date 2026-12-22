<script lang="ts">
  import { untrack } from 'svelte';
  import type { FxEvent } from '../app/state';
  import { RESOURCES } from '../domain/economy/resources';
  import { ANOMALY_INFO } from '../domain/travel/anomalies';
  import { cssColor } from '../core/color';
  import { ETHOS_INFO } from '../domain/politics/factions';
  import { roleEffect, ROLES } from '../domain/crew/crew';

  /**
   * Celebrates the events the controller queues: a floating profit figure for a sale, a banner
   * with a burst of sparks for a goal, a full-screen flourish for a rank. Purely decorative.
   */
  let { fx }: { fx: FxEvent[] } = $props();

  type Shown = { key: number; event: FxEvent; delay: number };
  /** A coin flying from where the money was made to the credits gauge. */
  type Coin = { key: number; x: number; y: number; dx: number; dy: number; delay: number };
  let coins = $state<Coin[]>([]);
  let coinKey = 0;

  /** Credits each event brings in, for the coin shower: none for most events. */
  function payout(event: FxEvent): number {
    switch (event.kind) {
      case 'sale':
        return Math.max(0, event.profit);
      case 'contract':
        return event.contract.reward;
      case 'goal':
        return event.goal.reward;
      case 'anomaly':
        return event.anomaly.credits;
      case 'bounty':
        return event.change === 'claimed' ? event.bounty.reward : 0;
      case 'battle':
        return event.credits;
      case 'dividend':
        return event.amount;
      case 'cache':
        return event.cache.kind === 'credits' ? event.got : 0;
      default:
        return 0;
    }
  }

  /** Throws coins from the middle of the screen to the credits gauge: more for bigger payouts. */
  function shower(amount: number, delay: number) {
    const gauge = document.querySelector('[data-testid="credits"]')?.parentElement;
    if (!gauge) return;
    const to = gauge.getBoundingClientRect();
    const tx = to.left + to.width * 0.35;
    const ty = to.top + to.height / 2;
    const n = Math.min(14, 3 + Math.floor(Math.log2(1 + amount / 20)));
    const fresh: Coin[] = Array.from({ length: n }, (_, i) => {
      const x = window.innerWidth / 2 + (Math.random() - 0.5) * 120;
      const y = window.innerHeight * 0.55 + (Math.random() - 0.5) * 80;
      return { key: ++coinKey, x, y, dx: tx - x, dy: ty - y, delay: delay + i * 45 };
    });
    coins = [...coins, ...fresh];
    const keys = new Set(fresh.map((c) => c.key));
    later(delay + n * 45 + 900, () => (coins = coins.filter((c) => !keys.has(c.key))));
  }
  let floats = $state<Shown[]>([]);
  let banners = $state<Shown[]>([]);
  let rankUp = $state<Extract<FxEvent, { kind: 'rank' }> | null>(null);
  // Events already in the state when the page loads were celebrated before.
  let seen = untrack(() => fx.at(-1)?.id ?? 0);
  let rankTimer: ReturnType<typeof setTimeout> | undefined;

  const later = (ms: number, fn: () => void) => setTimeout(fn, ms);
  let layer: HTMLDivElement;

  /**
   * The layer is a popover so it can sit in the top layer, above the modal station dialog;
   * showing it again lifts it above anything opened since.
   */
  function raise() {
    if (!layer?.showPopover) return;
    if (layer.matches(':popover-open')) layer.hidePopover();
    layer.showPopover();
  }

  $effect(() => {
    // Jumps are heard, not shown; battles have their own result screen, but still pay coins.
    const all = fx.filter((e) => e.id > seen);
    for (const e of all) if (e.kind === 'battle' && e.credits > 0) shower(e.credits, 300);
    const fresh = all.filter((e) => e.kind !== 'jump' && e.kind !== 'battle');
    seen = Math.max(seen, fx.at(-1)?.id ?? 0);
    if (fresh.length === 0) return;
    raise();
    untrack(() => {
      let bannerDelay = 0;
      for (const event of fresh) {
        const amount = payout(event);
        if (amount > 0) shower(amount, bannerDelay);
        if (event.kind === 'sale' || event.kind === 'dividend') {
          floats = [...floats, { key: event.id, event, delay: 0 }];
          later(1800, () => (floats = floats.filter((f) => f.key !== event.id)));
        } else if (event.kind === 'rank') {
          const show = event;
          later(bannerDelay, () => {
            rankUp = show;
            clearTimeout(rankTimer);
            rankTimer = later(2600, () => (rankUp = null));
          });
          bannerDelay += 600;
        } else {
          const delay = bannerDelay;
          banners = [...banners, { key: event.id, event, delay }];
          bannerDelay += 450;
          later(delay + 3200, () => (banners = banners.filter((b) => b.key !== event.id)));
        }
      }
    });
  });

  const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
  /** Directions of the sparks a goal banner throws out. */
  const SPARKS = Array.from({ length: 14 }, (_, i) => {
    const angle = (i / 14) * Math.PI * 2;
    const dist = 60 + (i % 3) * 22;
    return { x: Math.cos(angle) * dist, y: Math.sin(angle) * dist * 0.6, hue: (i * 47) % 360 };
  });
</script>

<div class="fx-layer" popover="manual" aria-live="polite" bind:this={layer}>
  {#each coins as coin (coin.key)}
    <span
      class="fx-coin"
      aria-hidden="true"
      style:left="{coin.x}px"
      style:top="{coin.y}px"
      style:--dx="{coin.dx}px"
      style:--dy="{coin.dy}px"
      style:--delay="{coin.delay}ms"
    ></span>
  {/each}
  {#each floats as { key, event } (key)}
    {#if event.kind === 'sale'}
      <div class="fx-float" class:loss={event.profit < 0}>
        {event.profit >= 0 ? '+' : '−'}{fmt(Math.abs(event.profit))} cr
        <small>{event.qty}× {RESOURCES[event.resource].name}</small>
        {#if event.rep}<small class="fx-rep">+{event.rep} standing</small>{/if}
      </div>
    {:else if event.kind === 'dividend'}
      <div class="fx-float fx-dividend">
        +{fmt(event.amount)} cr
        <small>dividends</small>
      </div>
    {/if}
  {/each}

  <div class="fx-banners">
    {#each banners as { key, event, delay } (key)}
      <div
        class="fx-banner fx-{event.kind}"
        class:tone-good={event.kind === 'notice' && event.tone === 'good'}
        class:tone-bad={event.kind === 'notice' && event.tone === 'bad'}
        class:left={event.kind === 'crew' && event.change === 'left'}
        style:--hue={event.kind === 'crew' ? event.member.hue : undefined}
        style:--delay="{delay}ms"
      >
        {#if event.kind === 'goal'}
          <span class="fx-burst" aria-hidden="true">
            {#each SPARKS as spark, i (i)}
              <i style:--x="{spark.x}px" style:--y="{spark.y}px" style:--h={spark.hue}></i>
            {/each}
          </span>
          <span class="fx-icon goal-{event.goal.track}" aria-hidden="true">{event.goal.icon}</span>
          <span class="fx-text">
            <small>Goal complete</small>
            <strong>{event.goal.title}</strong>
          </span>
          <span class="fx-reward">+{fmt(event.goal.reward)} cr</span>
        {:else if event.kind === 'discovery'}
          <span class="fx-icon" aria-hidden="true">✧</span>
          <span class="fx-text">
            <small>New system charted</small>
            <strong>{event.systemName}</strong>
          </span>
          <span class="fx-reward xp">+{event.xp} xp</span>
        {:else if event.kind === 'contract'}
          <span class="fx-burst" aria-hidden="true">
            {#each SPARKS as spark, i (i)}
              <i style:--x="{spark.x}px" style:--y="{spark.y}px" style:--h={spark.hue}></i>
            {/each}
          </span>
          <span class="fx-icon" aria-hidden="true">▣</span>
          <span class="fx-text">
            <small>Contract fulfilled</small>
            <strong>{event.contract.qty} {RESOURCES[event.contract.resource].name}</strong>
          </span>
          <span class="fx-reward">+{fmt(event.contract.reward)} cr</span>
        {:else if event.kind === 'achievement'}
          <span class="fx-medal" aria-hidden="true">{event.icon}</span>
          <span class="fx-text">
            <small>Achievement</small>
            <strong>{event.name}</strong>
            <em class="fx-detail">{event.detail}</em>
          </span>
          <span class="fx-reward">+{fmt(event.xp)} xp</span>
        {:else if event.kind === 'anomaly'}
          {@const info = ANOMALY_INFO[event.anomaly.kind]}
          <span class="fx-burst" aria-hidden="true">
            {#each SPARKS as spark, i (i)}
              <i style:--x="{spark.x}px" style:--y="{spark.y}px" style:--h={270 + (i % 4) * 20}></i>
            {/each}
          </span>
          <span class="fx-icon" aria-hidden="true">{info.icon}</span>
          <span class="fx-text">
            <small>Anomaly · {event.systemName}</small>
            <strong>{info.name}</strong>
            <em class="fx-detail">{info.detail}</em>
          </span>
          <span class="fx-reward">+{fmt(event.anomaly.credits)} cr</span>
        {:else if event.kind === 'standing'}
          {#if event.up}
            <span class="fx-burst" aria-hidden="true">
              {#each SPARKS as spark, i (i)}
                <i style:--x="{spark.x}px" style:--y="{spark.y}px" style:--h={spark.hue}></i>
              {/each}
            </span>
          {/if}
          <span
            class="fx-icon fx-flag"
            class:down={!event.up}
            style:--faction={cssColor(event.faction.color)}
            aria-hidden="true"
          >
            {ETHOS_INFO[event.faction.ethos].icon}
          </span>
          <span class="fx-text">
            <small>{event.up ? 'Standing rises' : 'Standing falls'} · {event.faction.name}</small>
            <strong>
              {event.standing.name}{#if event.up && event.standing.saleBonus > 0}
                · sales +{Math.round(
                  event.standing.saleBonus * 100
                )}%{/if}{#if event.standing.id === 'hostile'}
                · docking banned{/if}
            </strong>
          </span>
          <span></span>
        {:else if event.kind === 'crew'}
          <span class="avatar" style:--hue={event.member.hue} aria-hidden="true">
            <span class="initials">
              {event.member.name
                .split(' ')
                .map((w) => w[0])
                .join('')}
            </span>
            <span class="role-badge">{ROLES[event.member.role].icon}</span>
          </span>
          <span class="fx-text">
            <small>
              {event.change === 'promoted'
                ? 'Crew level up'
                : event.change === 'hired'
                  ? 'New crew'
                  : 'Crew walked off: unpaid'}
            </small>
            <strong>{event.member.name} · {ROLES[event.member.role].name}</strong>
            {#if event.change !== 'left'}
              <em class="fx-detail">{roleEffect(event.member.role, event.member.level)}</em>
            {/if}
          </span>
          <span class="fx-reward">
            {event.change === 'promoted' ? `Lv ${event.member.level}` : ''}
          </span>
        {:else if event.kind === 'bounty'}
          {#if event.change === 'claimed'}
            <span class="fx-burst" aria-hidden="true">
              {#each SPARKS as spark, i (i)}
                <i style:--x="{spark.x}px" style:--y="{spark.y}px" style:--h={(i * 13) % 50}></i>
              {/each}
            </span>
          {/if}
          <span class="fx-icon fx-skull" aria-hidden="true">☠</span>
          <span class="fx-text">
            <small>{event.change === 'claimed' ? 'Bounty claimed' : 'Bounty lapsed'}</small>
            <strong>{event.bounty.target}</strong>
            <em class="fx-detail">{event.bounty.factionName}</em>
          </span>
          <span class="fx-reward" class:lost={event.change === 'expired'}>
            {event.change === 'claimed' ? '+' : '−'}{fmt(event.bounty.reward)}
          </span>
        {:else if event.kind === 'outpost'}
          <span class="fx-icon fx-outpost-icon" aria-hidden="true">⚒</span>
          <span class="fx-text">
            <small>
              {event.change === 'built'
                ? 'Outpost raised'
                : event.change === 'upgraded'
                  ? `Outpost level ${event.outpost.level}`
                  : event.change === 'collected'
                    ? 'Outpost collected'
                    : 'Outpost store full'}
            </small>
            <strong>{event.outpost.planetName} · {event.outpost.systemName}</strong>
          </span>
          <span class="fx-reward">
            {event.change === 'collected' ? `+${event.qty}` : event.change === 'full' ? '⏏' : ''}
          </span>
        {:else if event.kind === 'warp'}
          <span class="fx-burst" aria-hidden="true">
            {#each SPARKS as spark, i (i)}
              <i
                style:--x="{spark.x * 1.4}px"
                style:--y="{spark.y * 1.4}px"
                style:--h={260 + (i % 5) * 18}
              ></i>
            {/each}
          </span>
          <span class="fx-icon fx-hole" aria-hidden="true">◉</span>
          <span class="fx-text">
            <small>Through the singularity · {fmt(event.distance)} ly</small>
            <strong>{event.systemName}</strong>
            <em class="fx-detail">
              Out of its twin{event.damage > 0 ? ` · tidal forces cost ${event.damage} hull` : ''}
            </em>
          </span>
          {#if event.xp > 0}<span class="fx-reward xp">+{event.xp} xp</span>{/if}
        {:else if event.kind === 'territory'}
          <span
            class="fx-icon fx-flag"
            style:--faction={cssColor(event.faction.color)}
            aria-hidden="true"
          >
            {ETHOS_INFO[event.faction.ethos].icon}
          </span>
          <span class="fx-text">
            <small>Entering territory</small>
            <strong>{event.faction.name}</strong>
            <em class="fx-detail">
              {event.standing.name} · {ETHOS_INFO[event.faction.ethos].likes.toLowerCase()}
            </em>
          </span>
          <span></span>
        {:else if event.kind === 'stake'}
          <span class="fx-icon" aria-hidden="true">◈</span>
          <span class="fx-text">
            <small>Stake raised</small>
            <strong>{event.holding.planetName} refinery · level {event.holding.level}</strong>
          </span>
          <span class="fx-reward">{event.holding.level}/5</span>
        {:else if event.kind === 'boom'}
          <span class="fx-icon" aria-hidden="true">📈</span>
          <span class="fx-text">
            <small>Market boom</small>
            <strong>
              {event.boom.systemName} pays ×{event.boom.factor} for {event.boom.colour} gas
            </strong>
          </span>
          <span class="gas-dot gas-{event.boom.colour} fx-boom-dot" aria-hidden="true"></span>
        {:else if event.kind === 'cache'}
          <span class="fx-icon fx-cache-icon" aria-hidden="true">✧</span>
          <span class="fx-text">
            <small>Salvage cache</small>
            <strong>
              {#if event.cache.kind === 'credits'}
                {fmt(event.got)} cr in a drifting pod
              {:else if event.cache.kind === 'gas'}
                {event.got > 0
                  ? `${event.got} ${RESOURCES[event.cache.resource].name} hauled aboard`
                  : 'Gas canisters, but no room aboard'}
              {:else}
                Old nav data recovered
              {/if}
            </strong>
          </span>
          <span class="fx-reward" class:xp={event.cache.kind === 'data'}>
            {event.cache.kind === 'credits'
              ? `+${fmt(event.got)} cr`
              : event.cache.kind === 'data'
                ? `+${event.got} xp`
                : event.got > 0
                  ? `+${event.got}`
                  : ''}
          </span>
        {:else if event.kind === 'streak'}
          <span class="fx-icon fx-flame" aria-hidden="true">🔥</span>
          <span class="fx-text">
            <small>Trade streak</small>
            <strong>×{event.count} · sales pay +{Math.round(event.bonus * 100)}%</strong>
          </span>
          <span></span>
        {:else if event.kind === 'streak-lost'}
          <span class="fx-icon" aria-hidden="true">💨</span>
          <span class="fx-text">
            <small>Streak cooled</small>
            <strong>Your ×{event.count} streak went cold</strong>
          </span>
          <span></span>
        {:else if event.kind === 'notice'}
          <span class="fx-icon" aria-hidden="true">
            {event.tone === 'good' ? '✔' : event.tone === 'bad' ? '✖' : '•'}
          </span>
          <span class="fx-text">
            <small>{event.title}</small>
            <strong class="fx-detail">{event.detail}</strong>
          </span>
          <span></span>
        {:else if event.kind === 'expired'}
          <span class="fx-icon" aria-hidden="true">⌛</span>
          <span class="fx-text">
            <small>Contract expired</small>
            <strong>{event.contract.toName} never got its gas</strong>
          </span>
          <span class="fx-reward lost">−{fmt(event.contract.reward)}</span>
        {/if}
      </div>
    {/each}
  </div>

  {#if rankUp}
    {#key rankUp.id}
      <div class="fx-rank">
        <div class="fx-rank-rays" aria-hidden="true"></div>
        <small>Promoted</small>
        <strong>★ {rankUp.rank.title} ★</strong>
        <span>Sales now pay +{Math.round(rankUp.bonus * 100)}%</span>
        {#if rankUp.perk}<span class="fx-perk">✦ {rankUp.perk}</span>{/if}
      </div>
    {/key}
  {/if}
</div>

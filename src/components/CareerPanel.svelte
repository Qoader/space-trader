<script lang="ts">
  import type { GameSnapshot } from '../app/snapshot';
  import CrewCard from './CrewCard.svelte';
  import { ROLE_IDS } from '../domain/crew/crew';
  import { RANK_PERKS, RANKS, SALE_BONUS_PER_RANK } from '../domain/career/career';

  let {
    career,
    seed,
    holdings,
    factions,
    crew,
    outposts,
    wages,
    income,
    achievements,
    onClose
  }: {
    career: GameSnapshot['career'];
    seed: number;
    holdings: GameSnapshot['holdings'];
    factions: GameSnapshot['factions'];
    crew: GameSnapshot['crew'];
    outposts: GameSnapshot['outposts'];
    wages: number;
    achievements: GameSnapshot['achievements'];
    income: number;
    onClose: () => void;
  } = $props();
  let dialog: HTMLDialogElement;

  $effect(() => {
    if (!dialog.open) dialog.showModal();
  });

  const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
  const STATS = $derived([
    ['Lifetime profit', `${fmt(career.stats.profit)} cr`],
    ['Best single sale', `${fmt(career.stats.bestSale)} cr`],
    ['Sales', fmt(career.stats.sales)],
    ['Systems visited', fmt(career.stats.visited)],
    ['Farthest from home', `${fmt(career.stats.farthest)} ly`],
    ['Parts fitted', fmt(career.stats.parts)],
    ['Contracts', fmt(career.stats.contracts)],
    ['Anomalies', fmt(career.stats.anomalies)],
    ['Battles won', fmt(career.stats.victories)]
  ]);
</script>

<dialog
  bind:this={dialog}
  class="career"
  aria-labelledby="career-title"
  oncancel={(e) => {
    e.preventDefault();
    onClose();
  }}
  onclick={(e) => e.target === dialog && onClose()}
>
  <header>
    <div>
      <p class="career-kicker">Captain's career · galaxy {seed}</p>
      <h2 id="career-title">
        <span class="career-star" aria-hidden="true">★</span>{career.rank.title}
      </h2>
    </div>
    <button onclick={onClose}>Close</button>
  </header>

  <div class="career-rank">
    <div class="rank-track" aria-hidden="true">
      <span style:--fill={career.rankFraction}></span>
    </div>
    <p>
      {#if career.next}
        {fmt(career.xp)} / {fmt(career.next.xp)} xp to <strong>{career.next.title}</strong>
      {:else}
        Top rank reached: {fmt(career.xp)} xp
      {/if}
    </p>
    <p class="perk">
      Sales pay <strong>+{Math.round(career.saleBonus * 100)}%</strong>
      {#if career.next}· next rank +{Math.round(
          (career.saleBonus + SALE_BONUS_PER_RANK) * 100
        )}%{/if}
    </p>
  </div>

  <h3>Goals</h3>
  <ul class="career-goals">
    {#each career.goals as goal (goal.track)}
      <li class="goal-{goal.track}">
        <span class="goal-icon" aria-hidden="true">{goal.icon}</span>
        <div>
          <strong>{goal.title}</strong>
          <div class="goal-bar"><span style:--fill={goal.fraction}></span></div>
          <small>
            {fmt(goal.progress)} / {fmt(goal.target)}
            {goal.unit} · reward {fmt(goal.reward)} cr · goal {goal.level + 1}
          </small>
        </div>
      </li>
    {/each}
  </ul>

  <h3>Ranks</h3>
  <ol class="rank-ladder">
    {#each RANKS as rank (rank.index)}
      <li
        class:done={rank.index < career.rank.index}
        class:current={rank.index === career.rank.index}
      >
        <span>{rank.title}</span>
        <small>{fmt(rank.xp)} xp · +{Math.round(rank.index * SALE_BONUS_PER_RANK * 100)}%</small>
        {#if RANK_PERKS[rank.index]}<small class="perk-line">✦ {RANK_PERKS[rank.index]}</small>{/if}
      </li>
    {/each}
  </ol>

  <h3>Crew · {crew.length}/{ROLE_IDS.length}{wages > 0 ? ` · ${wages} cr per jump` : ''}</h3>
  {#if crew.length > 0}
    <ul class="crew-list">
      {#each crew as member (member.id)}
        <li><CrewCard {member} /></li>
      {/each}
    </ul>
  {:else}
    <p class="cantina-note">No officers yet: settlements' cantinas have recruits for hire.</p>
  {/if}

  {#if factions.length > 0}
    <h3>Factions · {factions.length} met</h3>
    <ul class="faction-list">
      {#each factions as faction (faction.id)}
        <li class="standing-{faction.standing.id}" style:--faction={faction.color}>
          <span class="faction-flag" aria-hidden="true">{faction.ethosIcon}</span>
          <div>
            <strong>{faction.name}</strong>
            <div class="faction-meter" aria-hidden="true">
              <span class="faction-meter-fill" style:--rep={(faction.reputation + 100) / 200}
              ></span>
              {#each [-30, -10, 15, 45, 80] as mark (mark)}
                <i style:--at={(mark + 100) / 200}></i>
              {/each}
            </div>
            <small>
              {faction.standing.name} ({faction.reputation > 0 ? '+' : ''}{faction.reputation})
              {#if faction.standing.saleBonus > 0}· sales +{Math.round(
                  faction.standing.saleBonus * 100
                )}% · parts −{Math.round(faction.standing.discount * 100)}%{/if}
              · {faction.ethosName}: {faction.likes.toLowerCase()}
            </small>
          </div>
        </li>
      {/each}
    </ul>
  {/if}

  {#if outposts.length > 0}
    <h3>Outposts · {outposts.length}</h3>
    <ul class="portfolio">
      {#each outposts as outpost (outpost.planetId)}
        <li>
          <span>
            {outpost.planetName}
            <small>
              {outpost.systemName} · {outpost.stored}/{outpost.storage}
              <span class="gas-dot gas-{outpost.colour}" aria-hidden="true"></span>
              T{outpost.resource.slice(-1)}
            </small>
          </span>
          <span class="stake-pips" aria-label="Level {outpost.level}">
            {#each Array.from({ length: 5 }, (_, i) => i) as i (i)}
              <i class:owned={i < outpost.level}></i>
            {/each}
          </span>
        </li>
      {/each}
    </ul>
  {/if}

  {#if holdings.length > 0}
    <h3>Stakes · +{fmt(income)} cr per jump</h3>
    <ul class="portfolio">
      {#each holdings as holding (holding.planetId)}
        <li>
          <span>{holding.planetName} <small>{holding.systemName}</small></span>
          <span class="stake-pips" aria-label="Level {holding.level}">
            {#each Array.from({ length: 5 }, (_, i) => i) as i (i)}
              <i class:owned={i < holding.level}></i>
            {/each}
          </span>
        </li>
      {/each}
    </ul>
  {/if}

  <h3>Achievements · {achievements.filter((a) => a.done).length}/{achievements.length}</h3>
  <ul class="medals">
    {#each achievements as medal (medal.id)}
      <li class:done={medal.done} title="{medal.name}: {medal.detail}">
        <span class="medal-icon" aria-hidden="true">{medal.icon}</span>
        <span>
          <strong>{medal.name}</strong>
          <small>{medal.detail}</small>
        </span>
      </li>
    {/each}
  </ul>

  <h3>Log</h3>
  <dl class="career-stats">
    {#each STATS as [label, value] (label)}
      <div>
        <dt>{label}</dt>
        <dd>{value}</dd>
      </div>
    {/each}
  </dl>
</dialog>

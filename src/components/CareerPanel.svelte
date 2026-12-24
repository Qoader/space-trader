<script lang="ts">
  import { fmt, pct } from './format';
  import type { GameSnapshot } from '../app/snapshot';

  let {
    career,
    seed,
    holdings,
    factions,
    outposts,
    income,
    achievements,
    infamy,
    onNewGalaxy,
    onClose
  }: {
    career: GameSnapshot['career'];
    seed: number;
    holdings: GameSnapshot['holdings'];
    factions: GameSnapshot['factions'];
    outposts: GameSnapshot['outposts'];
    achievements: GameSnapshot['achievements'];
    income: number;
    infamy: number;
    onNewGalaxy: () => void;
    onClose: () => void;
  } = $props();
  let dialog: HTMLDialogElement;

  $effect(() => {
    if (!dialog.open) dialog.showModal();
  });

  const STATS = $derived([
    ['Lifetime profit', `${fmt(career.stats.profit)} cr`],
    ['Best single sale', `${fmt(career.stats.bestSale)} cr`],
    ['Sales', fmt(career.stats.sales)],
    ['Systems visited', fmt(career.stats.visited)],
    ['Farthest from home', `${fmt(career.stats.farthest)} ly`],
    ['Parts fitted', fmt(career.stats.parts)],
    ['Contracts', fmt(career.stats.contracts)],
    ['Battles won', fmt(career.stats.victories)],
    ...(career.stats.raids > 0
      ? [
          ['Ships raided', fmt(career.stats.raids)],
          ['Plunder', `${fmt(career.stats.plunder)} cr`],
          ['Infamy', infamy.toFixed(1)]
        ]
      : [])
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
      <h2 id="career-title">Log</h2>
      <p>Galaxy {seed}</p>
    </div>
    <button onclick={onClose}>Close</button>
  </header>

  <section>
    <h3>Goals</h3>
    <ul class="rows">
      {#each career.goals as goal (goal.track)}
        <li class="goal">
          <span>{goal.title}</span>
          <small>{fmt(goal.progress)} / {fmt(goal.target)} {goal.unit}</small>
          <span class="meter"><span style:width="{goal.fraction * 100}%"></span></span>
        </li>
      {/each}
    </ul>
  </section>

  {#if factions.length > 0}
    <section>
      <h3>Factions</h3>
      <ul class="rows">
        {#each factions as faction (faction.id)}
          <li class="faction standing-{faction.standing.id}">
            <span>
              <i class="dot" style:background={faction.color} aria-hidden="true"></i>
              {faction.name}
            </span>
            <small>
              <span class="standing">{faction.standing.name}</span>
              {faction.reputation > 0 ? '+' : ''}{faction.reputation}
            </small>
            <span class="meter">
              <span style:width="{((faction.reputation + 100) / 200) * 100}%"></span>
            </span>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if outposts.length > 0}
    <section>
      <h3>Outposts</h3>
      <ul class="rows">
        {#each outposts as outpost (outpost.planetId)}
          <li>
            <span>
              <span class="gas-dot gas-{outpost.colour}" aria-hidden="true"></span>
              {outpost.planetName} <small>{outpost.systemName}</small>
            </span>
            <small>L{outpost.level} · {outpost.stored}/{outpost.storage}</small>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if holdings.length > 0}
    <section>
      <h3>Stakes <small>+{fmt(income)}/j</small></h3>
      <ul class="rows">
        {#each holdings as holding (holding.planetId)}
          <li>
            <span>{holding.planetName} <small>{holding.systemName}</small></span>
            <small class:empty={holding.pays === 0}>
              L{holding.level} · {pct(holding.yield)} · +{fmt(holding.pays)}/j
            </small>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  <section>
    <h3>
      Achievements <small>{achievements.filter((a) => a.done).length}/{achievements.length}</small>
    </h3>
    <ul class="medals">
      {#each achievements as medal (medal.id)}
        <li class:done={medal.done}>
          <span>{medal.name}</span>
          {#if medal.done}<small>{medal.detail}</small>{/if}
        </li>
      {/each}
    </ul>
  </section>

  <section>
    <h3>Record</h3>
    <dl class="stats">
      {#each STATS as [label, value] (label)}
        <div>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      {/each}
    </dl>
  </section>

  <footer>
    <button class="danger" onclick={onNewGalaxy}>New galaxy</button>
  </footer>
</dialog>

<style>
  .rows {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .rows li {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: baseline;
    gap: var(--space-1) var(--space-3);
    padding: var(--space-3) 0;
    border-bottom: 1px solid var(--line);
  }
  .rows li:last-child,
  .rows li:has(.meter) {
    border-bottom: 0;
  }
  .meter {
    grid-column: 1 / -1;
    height: 1px;
    background: var(--line);
  }
  .meter > span {
    display: block;
    height: 100%;
    background: var(--text);
  }
  .dot {
    display: inline-block;
    width: 6px;
    height: 6px;
    margin-right: var(--space-2);
    border-radius: 50%;
    vertical-align: 0.1em;
  }
  .standing {
    margin-right: var(--space-2);
    color: var(--text);
  }
  .medals {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
    gap: var(--space-3);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .medals li {
    display: grid;
    color: var(--faint);
  }
  .medals small {
    color: inherit;
    font-size: 0.75rem;
  }
  .medals li.done {
    color: var(--text);
  }
  .medals li.done small {
    color: var(--muted);
  }
  .stats {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
    gap: var(--space-4) var(--space-3);
    margin: 0;
  }
  .stats dt {
    color: var(--muted);
    font-size: 0.75rem;
  }
  .stats dd {
    margin: 0;
  }
  footer {
    margin-top: var(--space-6);
    padding-top: var(--space-4);
    border-top: 1px solid var(--line);
  }
</style>

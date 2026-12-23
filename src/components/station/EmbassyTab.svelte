<script lang="ts">
  import { fmt } from '../format';
  import type { GameController } from '../../app/gameController';
  import type { EmbassyView } from '../../app/views/factions';

  /** The local power's embassy: the captain's standing, gifts, and its neighbours. */
  let {
    embassy,
    credits,
    controller
  }: { embassy: EmbassyView; credits: number; controller: GameController } = $props();

  const f = $derived(embassy.faction);
  const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;
</script>

<div class="embassy standing-{f.standing.id}">
  <div class="head">
    <span>
      <i class="dot" style:background={f.color} aria-hidden="true"></i>
      {f.name}
    </span>
    <small>{f.planets} worlds</small>
  </div>
  <div class="meter"><span style:width="{((f.reputation + 100) / 200) * 100}%"></span></div>
  <p class="standing-line">
    <span class="standing">{f.standing.name}</span>
    <small>
      {signed(f.reputation) + (f.next ? ` · ${f.next.name} at ${signed(f.next.min)}` : '')}
    </small>
  </p>
  <button
    class="wide"
    disabled={embassy.gift.cost > credits || f.reputation >= 100}
    onclick={() => controller.sendGift()}
  >
    Gift · {fmt(embassy.gift.cost)} <small>+{embassy.gift.gain}</small>
  </button>
  {#if embassy.relations.length > 0}
    <ul class="rows">
      {#each embassy.relations as r (r.name)}
        <li>
          <span><i class="dot" style:background={r.color} aria-hidden="true"></i>{r.name}</span>
          <small class:bad={r.relation === 'war'} class:good={r.relation !== 'war'}>
            {r.relation === 'war' ? 'War' : 'Pact'}
          </small>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
  }
  .dot {
    display: inline-block;
    width: 6px;
    height: 6px;
    margin-right: var(--space-2);
    border-radius: 50%;
    vertical-align: 0.1em;
  }
  .standing-line {
    margin: 0 0 var(--space-5);
  }
  .standing {
    margin-right: var(--space-2);
  }
  .embassy .rows {
    margin-top: var(--space-4);
  }
</style>

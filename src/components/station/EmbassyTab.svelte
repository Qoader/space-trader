<script lang="ts">
  import { fmt, pct } from '../format';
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
      <i class="dot" style:background={f.color} data-cue="favour-{f.id}" aria-hidden="true"></i>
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
  {#if embassy.stakes}
    <p class="stakes">
      <span>Stakes <small>{embassy.stakes.count}</small></span>
      <small class:empty={embassy.stakes.pays === 0}>
        {`${pct(embassy.stakes.yield)} · +${fmt(embassy.stakes.pays)}/j`}
      </small>
    </p>
  {/if}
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
          <span class="relation">
            <small class:bad={r.relation === 'war'} class:good={r.relation !== 'war'}>
              {r.relation === 'war' ? 'War' : 'Pact'}
            </small>
            {#if r.marque}
              <button
                class="marque"
                disabled={r.marque.cost > credits}
                onclick={() => controller.buyMarque(r.id)}
                aria-label="Letter of marque against {r.name} for {r.marque.cost} cr"
              >
                Marque · {fmt(r.marque.cost)}
                {#if r.marque.jumpsLeft !== null}<small>{r.marque.jumpsLeft}j</small>{/if}
              </button>
            {/if}
          </span>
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
  .stakes {
    display: flex;
    justify-content: space-between;
    margin: 0 0 var(--space-4);
  }
  .embassy .rows {
    margin-top: var(--space-4);
  }
  .relation {
    display: inline-flex;
    align-items: center;
    gap: var(--space-3);
  }
  .marque {
    padding: var(--space-1) var(--space-2);
    font-size: 0.75rem;
  }
  .marque small {
    margin-left: var(--space-1);
    opacity: 0.7;
  }
</style>

<script lang="ts">
  import { fmt, pct } from '../format';
  import type { GameController } from '../../app/gameController';
  import type { StakeView } from '../../app/views/station';

  /** A stake in the refinery of the settlement docked at. */
  let {
    stake,
    credits,
    controller
  }: { stake: StakeView; credits: number; controller: GameController } = $props();

  const range = (n: number) => Array.from({ length: n }, (_, i) => i);
</script>

<div class="segments" aria-label="Stake level {stake.level} of {stake.max}">
  {#each range(stake.max) as i (i)}
    <span class:on={i < stake.level}></span>
  {/each}
</div>
<dl class="figures">
  <div>
    <dt>Level</dt>
    <dd>{stake.level}/{stake.max}</dd>
  </div>
  <div>
    <dt>Yield</dt>
    <dd class:empty={stake.yield === 0}>{pct(stake.yield)}</dd>
  </div>
  <div>
    <dt>Pays</dt>
    <dd>{stake.pays}/j</dd>
  </div>
  {#if stake.cost !== null}
    <div>
      <dt>Next</dt>
      <dd>{stake.next}/j</dd>
    </div>
    <div>
      <dt>Payback</dt>
      <dd>
        {stake.next > stake.pays
          ? `${fmt(Math.ceil(stake.cost / (stake.next - stake.pays)))} j`
          : '—'}
      </dd>
    </div>
  {/if}
</dl>
{#if stake.locked}
  <p class="empty">{stake.locked}</p>
  {#if stake.color}
    <div
      class="meter"
      role="meter"
      aria-label="Standing toward Allied"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(stake.trust * 100)}
    >
      <span style:width="{stake.trust * 100}%"></span>
    </div>
  {/if}
{:else if stake.cost !== null}
  <button class="primary wide" disabled={stake.cost > credits} onclick={() => controller.invest()}>
    Invest · {fmt(stake.cost)}
  </button>
{/if}

<style>
  .segments {
    display: flex;
    gap: 3px;
    margin-bottom: var(--space-5);
  }
  .segments span {
    flex: 1;
    height: 3px;
    background: var(--line-strong);
  }
  .segments span.on {
    background: var(--text);
  }
</style>

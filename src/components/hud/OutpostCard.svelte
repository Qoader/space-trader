<script lang="ts">
  import { fmt } from '../format';
  import type { GameController } from '../../app/gameController';
  import type { OutpostView } from '../../app/views/outposts';
  import { RESOURCES } from '../../domain/economy/resources';

  /** The captain's outpost on the orbited planet: its store, and collecting or upgrading it. */
  let {
    outpost,
    credits,
    controller
  }: { outpost: OutpostView; credits: number; controller: GameController } = $props();

  const info = $derived(RESOURCES[outpost.resource]);
</script>

<div class="outpost" aria-label="Your outpost">
  <div class="head">
    <span class="label">Outpost {outpost.level}{outpost.untapped ? ' · untapped' : ''}</span>
    <span>
      <span class="gas-dot gas-{info.colour}" aria-hidden="true"></span>
      {outpost.stored}/{outpost.storage} <small>+{outpost.output}/j</small>
    </span>
  </div>
  <div class="row">
    <button
      class="primary"
      disabled={outpost.stored === 0}
      onclick={() => controller.collectOutpost()}
    >
      Collect {outpost.stored}
    </button>
    {#if outpost.upgrade !== null}
      <button disabled={credits < outpost.upgrade} onclick={() => controller.upgradeOutpost()}>
        Upgrade · {fmt(outpost.upgrade)}
      </button>
    {/if}
  </div>
</div>

<style>
  .outpost {
    display: grid;
    gap: var(--space-3);
    width: min(100%, 22rem);
    padding: var(--space-4);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  small {
    margin-left: var(--space-2);
    color: inherit;
    opacity: 0.6;
    font-weight: 400;
  }
  .row {
    display: flex;
    gap: var(--space-2);
  }
  .row button {
    flex: 1;
  }
</style>

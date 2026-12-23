<script lang="ts">
  import type { GameController } from '../../app/gameController';
  import type { GameSnapshot } from '../../app/snapshot';
  import OutpostCard from './OutpostCard.svelte';

  /** What the ship can do where it is: build, collect, dive, dock, or leave the map. */
  let { snapshot, controller }: { snapshot: GameSnapshot; controller: GameController } = $props();

  const fmt = (n: number) => n.toLocaleString('en-US');
  const credits = $derived(snapshot.ship.credits);
  /** The orbited body, unless docked: the only time the station's door shows. */
  const outside = $derived(snapshot.docked ? null : snapshot.orbiting);
  const amnesty = $derived(outside?.civilization ? (snapshot.faction?.amnesty ?? null) : null);
</script>

<nav class="actions" aria-label="Ship controls">
  {#if snapshot.view === 'system' && !snapshot.warping}
    {#if snapshot.site?.kind === 'outpost' && !snapshot.docked}
      <OutpostCard outpost={snapshot.site.outpost} {credits} {controller} />
    {:else if snapshot.site?.kind === 'free' && !snapshot.docked}
      <button disabled={credits < snapshot.site.cost} onclick={() => controller.buildOutpost()}>
        Build outpost · {fmt(snapshot.site.cost)}
      </button>
    {/if}
    {#if snapshot.blackHole}
      {@const hole = snapshot.blackHole}
      <button class="primary" onclick={() => controller.diveBlackHole()}>
        Dive
        <small>{`${hole.twinName ?? 'Unknown'} · ${fmt(hole.distance)} ly`}</small>
      </button>
    {/if}
    {#if amnesty !== null}
      <button class="danger" disabled={credits < amnesty} onclick={() => controller.payAmnesty()}>
        Pay amnesty · {fmt(amnesty)}
      </button>
    {:else if outside && (outside.civilization || outside.refinery)}
      <button class="primary" onclick={() => controller.dock()}>Dock at {outside.name}</button>
    {/if}
  {:else if snapshot.view === 'galaxy'}
    <button onclick={() => controller.showSystem()} disabled={snapshot.jumpingTo !== null}>
      Back to system
    </button>
  {/if}
</nav>

<style>
  .actions {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4) max(var(--space-5), env(safe-area-inset-bottom));
  }
  .actions > button {
    min-width: 12rem;
    background-color: var(--surface);
  }
  .actions > button.primary {
    background-color: var(--text);
  }
  small {
    margin-left: var(--space-2);
    color: inherit;
    opacity: 0.6;
    font-weight: 400;
  }
</style>

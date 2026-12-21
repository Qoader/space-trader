<script lang="ts">
  import type { GameController } from '../app/gameController';
  import type { GameSnapshot } from '../app/snapshot';
  import { cargoUsed } from '../domain/economy/resources';

  let {
    snapshot,
    controller,
    onNewGalaxy
  }: { snapshot: GameSnapshot; controller: GameController; onNewGalaxy: () => void } = $props();

  const pct = (value: number, max: number) => Math.round((value / max) * 100);
</script>

<header class="hud-top">
  <div class="title-row">
    <h1 data-testid="system-name">{snapshot.system.name}</h1>
    <span class="seed">Galaxy <span data-testid="seed">{snapshot.seed}</span></span>
  </div>
  <dl class="gauges">
    <div>
      <dt>Credits</dt>
      <dd data-testid="credits">{snapshot.ship.credits}</dd>
    </div>
    <div>
      <dt>Hull</dt>
      <dd data-testid="hull">{pct(snapshot.ship.hull, snapshot.stats.maxHull)}%</dd>
    </div>
    <div>
      <dt>Cargo</dt>
      <dd data-testid="cargo">{cargoUsed(snapshot.ship.cargo)}/{snapshot.stats.cargoCapacity}</dd>
    </div>
  </dl>
</header>

{#if snapshot.message && !snapshot.docked}
  <div class="toast" role="status">
    <span>{snapshot.message}</span>
    <button aria-label="Dismiss message" onclick={() => controller.dismissMessage()}>×</button>
  </div>
{/if}

<nav class="hud-bottom" aria-label="Ship controls">
  {#if snapshot.view === 'system'}
    {#if (snapshot.orbiting?.civilization || snapshot.orbiting?.refinery) && !snapshot.docked}
      <button class="primary" onclick={() => controller.dock()}>
        Dock at {snapshot.orbiting.name}
      </button>
    {/if}
  {:else}
    <button onclick={() => controller.showSystem()} disabled={snapshot.jumpingTo !== null}>
      Back to system
    </button>
    <button onclick={onNewGalaxy} disabled={snapshot.jumpingTo !== null}>New galaxy</button>
  {/if}
</nav>

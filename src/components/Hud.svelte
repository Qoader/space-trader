<script lang="ts">
  import type { GameController } from '../app/gameController';
  import type { GameSnapshot } from '../app/snapshot';
  import { cargoUsed } from '../domain/economy/resources';

  let {
    snapshot,
    controller,
    onNewGalaxy
  }: { snapshot: GameSnapshot; controller: GameController; onNewGalaxy: () => void } = $props();
  let destinationsOpen = $state(false);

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
      <dt>Fuel</dt>
      <dd data-testid="fuel">{Math.floor(snapshot.ship.fuel)}/{snapshot.stats.maxFuel}</dd>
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
    {#if snapshot.orbiting?.civilization && !snapshot.docked}
      <button class="primary" onclick={() => controller.dock()}>
        Dock at {snapshot.orbiting.name}
      </button>
    {/if}
    <button onclick={() => (destinationsOpen = !destinationsOpen)} aria-expanded={destinationsOpen}>
      Destinations
    </button>
    <button onclick={() => controller.showGalaxy()}>Galaxy map</button>
  {:else}
    <button onclick={() => controller.showSystem()} disabled={snapshot.jumpingTo !== null}>
      Back to system
    </button>
    <button onclick={onNewGalaxy} disabled={snapshot.jumpingTo !== null}>New galaxy</button>
  {/if}
</nav>

{#if destinationsOpen && snapshot.view === 'system'}
  <ul class="sheet" aria-label="Destinations">
    {#each snapshot.planets as planet (planet.id)}
      <li>
        <button
          onclick={() => {
            controller.flyToPlanet(planet.id);
            destinationsOpen = false;
          }}
          disabled={snapshot.mode.kind === 'orbiting' && snapshot.mode.planetId === planet.id}
        >
          <span>{planet.name}</span>
          <small>
            {planet.kind}{planet.moon ? ' moon' : ''}{planet.civilization
              ? ` · ${planet.civilization}`
              : ''}
          </small>
        </button>
      </li>
    {/each}
  </ul>
{/if}

<script lang="ts">
  import type { GameController } from '../app/gameController';
  import type { GameSnapshot } from '../app/snapshot';
  import { STAR_TYPE_INFO } from '../domain/world/stars';
  import type { StarSystem } from '../domain/world/system';

  let { snapshot, controller }: { snapshot: GameSnapshot; controller: GameController } = $props();
  const starLabel = (system: StarSystem) =>
    `${STAR_TYPE_INFO[system.starType].name}${system.companion ? ' pair' : ''}`;
  const reachable = $derived(snapshot.jumps.filter((j) => j.inRange));
</script>

<section class="sheet jump-panel" aria-label="Jump targets">
  {#if snapshot.jumpingTo}
    <h2>Jumping to {snapshot.jumpingTo}…</h2>
    <p>Charging the drive.</p>
  {:else if snapshot.selectedJump}
    {@const target = snapshot.selectedJump}
    {@const name = snapshot.selectedScanned ? target.system.name : 'Unknown system'}
    <h2>{name}</h2>
    <p>
      {target.distance.toFixed(1)} ly · {target.fuelCost} fuel ·
      {snapshot.selectedScanned
        ? `${starLabel(target.system)} · ${target.system.planets.length} planets`
        : 'beyond sensor range'}
    </p>
    <button
      class="primary"
      disabled={!target.inRange || !target.affordable}
      onclick={() => controller.jumpTo(target.system.id)}
    >
      {#if !target.inRange}Out of range{:else if !target.affordable}Not enough fuel{:else}Jump to
        {name}{/if}
    </button>
    <button onclick={() => controller.selectSystem(null)}>Cancel</button>
  {:else}
    <h2>Systems in range</h2>
    <ul>
      {#each reachable as option (option.system.id)}
        <li>
          <button onclick={() => controller.selectSystem(option.system.id)}>
            <span>{option.system.name}</span>
            <small>{option.distance.toFixed(1)} ly · {option.fuelCost} fuel</small>
          </button>
        </li>
      {:else}
        <li>No system within jump range.</li>
      {/each}
    </ul>
  {/if}
</section>

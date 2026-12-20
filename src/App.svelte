<script lang="ts">
  import { onDestroy } from 'svelte';
  import { createGameController } from './game/gameController';
  import { optionsFromQuery } from './urlOptions';
  import GameCanvas from './components/GameCanvas.svelte';
  import Hud from './components/Hud.svelte';
  import StationDialog from './components/StationDialog.svelte';
  import JumpPanel from './components/JumpPanel.svelte';

  const controller = createGameController(optionsFromQuery(window.location.search));
  let snapshot = $state(controller.getSnapshot());
  const unsubscribe = controller.subscribe((next) => (snapshot = next));
  onDestroy(unsubscribe);
</script>

<main class="game">
  <GameCanvas {controller} />
  <Hud {snapshot} {controller} />
  {#if snapshot.view === 'galaxy'}
    <JumpPanel {snapshot} {controller} />
  {/if}
  {#if snapshot.docked && snapshot.orbiting?.civilization}
    <StationDialog {snapshot} {controller} />
  {/if}
</main>

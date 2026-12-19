<script lang="ts">
  import { onMount } from 'svelte';
  import type { GameController } from '../game/gameController';
  import { createGameRuntime } from '../render/gameRuntime';

  let { controller }: { controller: GameController } = $props();
  let host: HTMLDivElement;

  onMount(() => {
    const runtime = createGameRuntime(host, controller);
    return () => runtime.destroy();
  });
</script>

<div class="canvas-host" bind:this={host}></div>

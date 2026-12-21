<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { browserStore, newSession, startSession, storeSession } from './platform/session';
  import GameCanvas from './components/GameCanvas.svelte';
  import Hud from './components/Hud.svelte';
  import StationDialog from './components/StationDialog.svelte';
  import JumpPanel from './components/JumpPanel.svelte';
  import FxLayer from './components/FxLayer.svelte';
  import EncounterDialog from './components/EncounterDialog.svelte';

  const store = browserStore();
  const search = window.location.search;
  // Raw: a deep proxy would wrap the controller's mutable state, which the render loop reads.
  let session = $state.raw(startSession(search, store));
  // Set at once by the subscription below; the initial value is the same snapshot.
  let snapshot = $state(untrack(() => session.controller.getSnapshot()));

  // Snapshots are published only on discrete changes, so saving on each one is cheap.
  $effect(() => {
    const current = session;
    return current.controller.subscribe((next) => {
      snapshot = next;
      storeSession(current, store);
    });
  });

  // Game time moves between snapshots: save it too when the player leaves the page.
  onMount(() => {
    const saveNow = () => storeSession(session, store);
    const onVisibility = () => document.visibilityState === 'hidden' && saveNow();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', saveNow);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', saveNow);
    };
  });

  function newGalaxy() {
    if (!window.confirm('Start over in a new galaxy? Your ship and credits will be lost.')) return;
    session = newSession(search, session.persistent);
  }
</script>

<main class="game">
  {#key session}
    <GameCanvas controller={session.controller} />
  {/key}
  <Hud {snapshot} controller={session.controller} onNewGalaxy={newGalaxy} />
  {#if snapshot.view === 'galaxy'}
    <JumpPanel {snapshot} controller={session.controller} />
  {/if}
  {#if snapshot.docked && snapshot.market}
    <StationDialog {snapshot} controller={session.controller} />
  {/if}
  {#if snapshot.encounter}
    <EncounterDialog
      encounter={snapshot.encounter}
      credits={snapshot.ship.credits}
      controller={session.controller}
    />
  {/if}
  {#key session}
    <FxLayer fx={snapshot.fx} />
  {/key}
</main>

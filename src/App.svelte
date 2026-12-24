<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { browserStore, newSession, startSession, storeSession } from './platform/session';
  import GameCanvas from './components/GameCanvas.svelte';
  import Hud from './components/Hud.svelte';
  import StationDialog from './components/StationDialog.svelte';
  import JumpPanel from './components/JumpPanel.svelte';
  import GaugeCues from './components/GaugeCues.svelte';
  import BorderWash from './components/BorderWash.svelte';
  import EncounterDialog from './components/EncounterDialog.svelte';
  import BattleDialog from './components/BattleDialog.svelte';
  import ShipPanel from './components/ShipPanel.svelte';
  import { createSound } from './platform/sound';
  import { createSoundCues } from './platform/soundCues';
  import type { Gauges } from './components/cues';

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

  /** The ship and cargo screen: open from the HUD or the station, anywhere but in a fight. */
  let shipOpen = $state(false);

  const sound = createSound(store);
  let muted = $state(sound.muted);
  function toggleMute() {
    sound.setMuted(!muted);
    muted = sound.muted;
    sound.play('click');
  }

  // Sounds follow the snapshot: new events, an encounter appearing, docking.
  const cues = createSoundCues(untrack(() => snapshot));
  $effect(() => {
    for (const [name, intensity] of cues(snapshot)) sound.play(name, intensity);
  });

  // Every button ticks; the first gesture also starts audio, which browsers hold until then.
  onMount(() => {
    const onPointer = (e: PointerEvent) => {
      sound.unlock();
      const button = (e.target as Element | null)?.closest?.('button');
      if (button && !button.disabled) sound.play('click');
    };
    document.addEventListener('pointerdown', onPointer, true);
    return () => document.removeEventListener('pointerdown', onPointer, true);
  });

  /** The figures the HUD's visual cues follow. */
  const gauges: Gauges = $derived({
    credits: snapshot.ship.credits,
    hull: snapshot.ship.hull,
    maxHull: snapshot.stats.maxHull,
    cargo: snapshot.ship.cargo,
    stored: snapshot.ship.stored.length,
    inBattle: snapshot.battle !== null,
    fx: snapshot.fx
  });

  /** Starts over after confirmation; whether it did. */
  function newGalaxy(): boolean {
    if (!window.confirm('Start over in a new galaxy?')) return false;
    session = newSession(search, session.persistent);
    return true;
  }
</script>

<main class="game">
  {#key session}
    <GameCanvas controller={session.controller} />
  {/key}
  <Hud
    {snapshot}
    controller={session.controller}
    onNewGalaxy={newGalaxy}
    {muted}
    onToggleMute={toggleMute}
    onOpenShip={() => (shipOpen = true)}
  />
  {#if snapshot.view === 'galaxy'}
    <JumpPanel {snapshot} controller={session.controller} />
  {/if}
  {#if snapshot.docked && snapshot.market}
    <StationDialog
      {snapshot}
      controller={session.controller}
      onOpenShip={() => (shipOpen = true)}
    />
  {/if}
  {#if snapshot.battle}
    <BattleDialog
      battle={snapshot.battle}
      ship={snapshot.ship}
      stats={snapshot.stats}
      controller={session.controller}
      play={(name, n) => sound.play(name, n)}
    />
  {/if}
  {#if shipOpen && !snapshot.battle}
    <ShipPanel {snapshot} controller={session.controller} onClose={() => (shipOpen = false)} />
  {/if}
  {#if snapshot.encounter}
    <EncounterDialog
      encounter={snapshot.encounter}
      credits={snapshot.ship.credits}
      controller={session.controller}
      foe={snapshot.encounterFoe}
      ship={snapshot.ship}
      stats={snapshot.stats}
      factions={snapshot.factions}
    />
  {/if}
  {#key session}
    <GaugeCues {gauges} />
    <BorderWash fx={snapshot.fx} />
  {/key}
</main>

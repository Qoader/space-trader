<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { browserStore, newSession, startSession, storeSession } from './platform/session';
  import GameCanvas from './components/GameCanvas.svelte';
  import Hud from './components/Hud.svelte';
  import StationDialog from './components/StationDialog.svelte';
  import JumpPanel from './components/JumpPanel.svelte';
  import CoinShower from './components/CoinShower.svelte';
  import BorderWash from './components/BorderWash.svelte';
  import EncounterDialog from './components/EncounterDialog.svelte';
  import BattleDialog from './components/BattleDialog.svelte';
  import ShipPanel from './components/ShipPanel.svelte';
  import { createSound, type SoundName } from './platform/sound';
  import type { FxEvent } from './app/state';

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

  /** The sound each celebrated event makes. */
  function soundOf(event: FxEvent): [SoundName, number?] {
    switch (event.kind) {
      case 'sale':
        return event.profit > 0 ? ['coin', event.profit / 50] : ['loss'];
      case 'notice':
        return [event.tone === 'bad' ? 'bad' : 'good'];
      case 'expired':
        return ['bad'];
      case 'achievement':
        return ['goal'];
      case 'anomaly':
        return ['rank'];
      case 'dividend':
        return ['coin', 1];
      case 'stake':
        return ['contract'];
      case 'standing':
        return [event.up ? 'goal' : 'bad'];
      case 'territory':
        return ['herald'];
      case 'seized':
        return ['bad'];
      case 'contact':
        return ['rank'];
      case 'gift':
        return ['coin', 1];
      case 'diplomacy':
        return [event.news.to === 'war' ? 'bad' : 'herald'];
      case 'warp':
        return ['rank'];
      case 'bounty':
        return event.change === 'claimed' ? ['rank'] : ['bad'];
      case 'outpost':
        return event.change === 'built'
          ? ['contract']
          : event.change === 'upgraded'
            ? ['goal']
            : event.change === 'collected'
              ? ['cache']
              : ['good'];
      case 'crew':
        return event.change === 'promoted'
          ? ['goal']
          : event.change === 'hired'
            ? ['contract']
            : ['bad'];
      case 'module':
        return event.change === 'sold'
          ? ['coin', 1]
          : event.change === 'stored'
            ? ['cooled']
            : ['shield'];
      case 'battle':
        return event.outcome === 'won' || event.outcome === 'routed'
          ? ['goal']
          : event.outcome === 'lost'
            ? ['bad']
            : ['cooled'];
      default:
        return [event.kind];
    }
  }

  // Sounds follow the snapshot: new events, an encounter appearing, docking.
  let heard = untrack(() => snapshot.fx.at(-1)?.id ?? 0);
  let wasDocked = untrack(() => snapshot.docked);
  let hadEncounter = untrack(() => snapshot.encounter !== null);
  $effect(() => {
    const { fx, docked, encounter } = snapshot;
    for (const event of fx) {
      if (event.id <= heard) continue;
      const [name, intensity] = soundOf(event);
      sound.play(name, intensity);
    }
    heard = Math.max(heard, fx.at(-1)?.id ?? 0);
    if (docked && !wasDocked) sound.play('dock');
    wasDocked = docked;
    if (encounter && !hadEncounter) sound.play(encounter.kind === 'pirates' ? 'alarm' : 'bad');
    hadEncounter = encounter !== null;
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

  function newGalaxy() {
    if (!window.confirm('Start over in a new galaxy? Your ship and credits will be lost.')) return;
    session = newSession(search, session.persistent);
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
    />
  {/if}
  {#key session}
    <CoinShower fx={snapshot.fx} />
    <BorderWash fx={snapshot.fx} />
  {/key}
</main>

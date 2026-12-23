<script lang="ts">
  import type { GameController } from '../app/gameController';
  import type { GameSnapshot } from '../app/snapshot';
  import { HULLS, slotKindOf, slotsOf, type SlotId } from '../domain/ship/hulls';
  import { isCoreKind } from '../domain/ship/modules';
  import { holdUsed } from '../domain/ship/ship';
  import { ROLE_IDS } from '../domain/crew/crew';
  import CrewCard from './CrewCard.svelte';
  import ShipPreview from './ShipPreview.svelte';
  import StatValue from './StatValue.svelte';
  import SlotList from './ship/SlotList.svelte';
  import StatProfile from './ship/StatProfile.svelte';
  import HoldList from './ship/HoldList.svelte';

  /** The ship and cargo screen, open anywhere: fittings, profile, crew and hold. */
  let {
    snapshot,
    controller,
    onClose
  }: { snapshot: GameSnapshot; controller: GameController; onClose: () => void } = $props();

  let dialog: HTMLDialogElement;
  $effect(() => {
    if (!dialog.open) dialog.showModal();
  });

  const ship = $derived(snapshot.ship);
  const stats = $derived(snapshot.stats);
  const frame = $derived(HULLS[ship.look.hull]);
  const groups = $derived.by(() => {
    const slots = slotsOf(ship.look.hull);
    return [
      { title: 'Systems', slots: slots.filter((s) => isCoreKind(slotKindOf(s))) },
      { title: 'Hardpoints', slots: slots.filter((s) => !isCoreKind(slotKindOf(s))) }
    ];
  });
  const fighting = $derived(snapshot.battle !== null && snapshot.battle.outcome === null);
  /** The yard buys spare modules only while docked at a shipyard. */
  const resale = $derived(snapshot.services?.shipyard?.resale ?? null);
  const used = $derived(holdUsed(ship));
  let selected = $state<SlotId | null>(null);
</script>

<dialog
  bind:this={dialog}
  class="ship-panel"
  aria-labelledby="ship-title"
  oncancel={(e) => {
    e.preventDefault();
    onClose();
  }}
>
  <header>
    <div>
      <h2 id="ship-title">{frame.name}</h2>
      <p>{frame.role}</p>
    </div>
    <button onclick={onClose}>Close</button>
  </header>

  <div class="hero">
    <ShipPreview look={ship.look} size={88} thrust label="{frame.name} hull" />
    <div class="hull">
      <span class="label">Hull</span>
      <span>{Math.round(ship.hull)}/{stats.maxHull}</span>
      <span class="bar" aria-hidden="true">
        <i style:width="{(ship.hull / stats.maxHull) * 100}%"></i>
      </span>
    </div>
  </div>

  {#if snapshot.message}
    <p class="message" role="alert">{snapshot.message}</p>
  {/if}

  {#each groups as group (group.title)}
    <section>
      <h3>{group.title}</h3>
      {#if group.slots.length === 0}
        <p class="empty">None.</p>
      {/if}
      <SlotList slots={group.slots} {ship} {stats} {fighting} {controller} bind:selected />
    </section>
  {/each}

  <section>
    <h3>Profile</h3>
    <StatProfile {stats} />
  </section>

  <section>
    <h3>
      Crew <small>
        {`${snapshot.crew.length}/${ROLE_IDS.length}` +
          (snapshot.wages > 0 ? ` · −${snapshot.wages}/j` : '')}
      </small>
    </h3>
    {#if snapshot.crew.length > 0}
      <ul class="crew">
        {#each snapshot.crew as member (member.id)}
          <li><CrewCard {member} /></li>
        {/each}
      </ul>
    {:else}
      <p class="empty">None.</p>
    {/if}
  </section>

  <section>
    <h3>
      Hold <small class:gold={used >= stats.cargoCapacity} data-cue="hold">
        <StatValue value={used} higherIsBetter={false} />/{stats.cargoCapacity}
      </small>
    </h3>
    <HoldList {ship} {resale} {controller} />
  </section>
</dialog>

<style>
  .hero {
    display: flex;
    align-items: center;
    gap: var(--space-5);
    margin-bottom: var(--space-5);
  }
  .hull {
    display: grid;
    flex: 1;
    gap: var(--space-1);
  }
  .bar {
    height: 1px;
    background: var(--line-strong);
  }
  .bar i {
    display: block;
    height: 100%;
    background: var(--text);
  }
  .message {
    margin: 0 0 var(--space-4);
    color: var(--bad);
    font-size: 0.85rem;
  }
  .crew {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }
</style>

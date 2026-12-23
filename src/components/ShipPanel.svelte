<script lang="ts">
  import type { GameController } from '../app/gameController';
  import type { GameSnapshot } from '../app/snapshot';
  import { RESOURCES, type ResourceId } from '../domain/economy/resources';
  import { HULLS, slotKindOf, slotsOf, type SlotId } from '../domain/ship/hulls';
  import {
    DAMAGE_INFO,
    DAMAGE_TYPES,
    isCoreKind,
    MODULE_BULK,
    MODULES,
    moduleFacts,
    moduleName,
    SLOT_KIND_NAMES
  } from '../domain/ship/modules';
  import { holdUsed, shipStats, statChanges, type Ship } from '../domain/ship/ship';
  import { ROLE_IDS } from '../domain/crew/crew';
  import CrewCard from './CrewCard.svelte';
  import ModuleIcon, { GRADE_COLORS, GRADE_NAMES } from './ModuleIcon.svelte';
  import ShipPreview from './ShipPreview.svelte';
  import StatValue from './StatValue.svelte';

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
  const slots = $derived(slotsOf(ship.look.hull));
  const coreSlots = $derived(slots.filter((s) => isCoreKind(slotKindOf(s))));
  const combatSlots = $derived(slots.filter((s) => !isCoreKind(slotKindOf(s))));
  const fighting = $derived(snapshot.battle !== null && snapshot.battle.outcome === null);
  /** The yard buys spare modules only while docked at a shipyard. */
  const resale = $derived(snapshot.services?.shipyard?.resale ?? null);

  let selected = $state<SlotId | null>(null);

  const label = (slot: SlotId): string => {
    const kind = slotKindOf(slot);
    if (isCoreKind(kind)) return slot === 'containment' ? 'Gas tank' : SLOT_KIND_NAMES[kind];
    return `${SLOT_KIND_NAMES[kind]} ${slot.slice(-1)}`;
  };

  const compatible = (slot: SlotId) =>
    ship.stored
      .map((module, index) => ({ module, index }))
      .filter(({ module }) => MODULES[module.type].slot === slotKindOf(slot));

  /** Stored modules some slot could take: their slot glows. */
  const waiting = $derived(new Set(slots.filter((s) => compatible(s).length > 0)));

  function preview(next: Ship): string[] {
    return statChanges(stats, shipStats(next));
  }
  const fitPreview = (index: number, slot: SlotId): string[] => {
    const module = ship.stored[index]!;
    const there = ship.fitted[slot];
    const stored = ship.stored.filter((_, i) => i !== index);
    return preview({
      ...ship,
      fitted: { ...ship.fitted, [slot]: module },
      stored: there && there.grade > 0 ? [...stored, there] : stored
    });
  };

  const fit = (index: number, slot: SlotId) => controller.fitModule(index, slot);

  const pct = (p: number) => `${Math.round(p * 100)}%`;
  const gas = $derived(
    (Object.entries(ship.cargo) as [ResourceId, number][]).filter(([, qty]) => qty > 0)
  );
  const used = $derived(holdUsed(ship));
  /** Attack per damage type, for the mix bar. */
  const mix = $derived(
    DAMAGE_TYPES.map((type) => ({
      type,
      share: stats.weapons.filter((w) => w.spec.type === type).reduce((sum, w) => sum + w.damage, 0)
    })).filter((m) => m.share > 0)
  );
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

  {#each [{ title: 'Systems', list: coreSlots }, { title: 'Hardpoints', list: combatSlots }] as group (group.title)}
    <section>
      <h3>{group.title}</h3>
      {#if group.list.length === 0}
        <p class="empty">None.</p>
      {/if}
      <ul class="slots">
        {#each group.list as slot (slot)}
          {@const module = ship.fitted[slot]}
          {@const options = compatible(slot)}
          <li>
            <button
              class="slot"
              class:empty={!module}
              aria-pressed={selected === slot}
              aria-label="{label(slot)}: {module ? moduleName(module) : 'empty'}"
              data-testid="slot-{slot}"
              onclick={() => (selected = selected === slot ? null : slot)}
            >
              {#if module}
                <ModuleIcon type={module.type} grade={module.grade} size={28} still />
              {:else}
                <span class="socket" aria-hidden="true"></span>
              {/if}
              <span class="slot-label">{label(slot)}</span>
              <span class="slot-name">{module ? moduleName(module) : '—'}</span>
              {#if waiting.has(slot)}<span class="spare" aria-hidden="true">
                  {options.length}
                </span>{/if}
            </button>
            {#if selected === slot}
              <div class="drawer">
                {#if module}
                  <p class="detail">
                    <span style:color={GRADE_COLORS[module.grade]}>
                      {GRADE_NAMES[module.grade]}
                    </span>
                    · {moduleFacts(module).join(' · ')}
                  </p>
                  {#if !(isCoreKind(slotKindOf(slot)) && module.grade === 0)}
                    <button disabled={fighting} onclick={() => controller.unfitModule(slot)}>
                      {module.grade === 0 ? 'Scrap' : 'Move to hold'}
                    </button>
                  {/if}
                {/if}
                {#if options.length > 0}
                  <ul class="options">
                    {#each options as { module: m, index } (index)}
                      {@const changes = fitPreview(index, slot)}
                      <li>
                        <ModuleIcon type={m.type} grade={m.grade} size={28} still />
                        <span class="stack">
                          <span>{moduleName(m)}</span>
                          {#each changes as c (c)}<small class="good">{c}</small>{/each}
                        </span>
                        <button
                          class="primary"
                          disabled={fighting}
                          onclick={() => fit(index, slot)}
                        >
                          Fit
                        </button>
                      </li>
                    {/each}
                  </ul>
                {:else if !module}
                  <p class="empty">Nothing in the hold fits.</p>
                {/if}
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    </section>
  {/each}

  <section>
    <h3>Profile</h3>
    <dl class="stats">
      <div>
        <dt>Hull</dt>
        <dd><StatValue value={stats.maxHull} /></dd>
      </div>
      <div>
        <dt>Attack</dt>
        <dd>
          <StatValue value={stats.attack} />
          <span class="mix" aria-hidden="true">
            {#each mix as m (m.type)}
              <i style:background={DAMAGE_INFO[m.type].color} style:flex={m.share}></i>
            {/each}
          </span>
        </dd>
      </div>
      <div>
        <dt>Shield</dt>
        <dd><StatValue value={stats.shield} /></dd>
      </div>
      <div>
        <dt>Armour</dt>
        <dd><StatValue value={stats.armour} format={pct} /></dd>
      </div>
      <div>
        <dt>Dodge</dt>
        <dd><StatValue value={stats.dodge} format={pct} /></dd>
      </div>
      <div>
        <dt>Aim</dt>
        <dd>+<StatValue value={stats.aim} format={pct} /></dd>
      </div>
      <div>
        <dt>Escape</dt>
        <dd>+<StatValue value={stats.escape} format={pct} /></dd>
      </div>
      <div>
        <dt>Jump</dt>
        <dd><StatValue value={stats.jumpRange} format={(n) => `${Math.round(n)} ly`} /></dd>
      </div>
      <div>
        <dt>Sensors</dt>
        <dd><StatValue value={stats.sensorRange} format={(n) => `${Math.round(n)} ly`} /></dd>
      </div>
      {#if stats.intercept > 0}
        <div>
          <dt>Intercept</dt>
          <dd><StatValue value={stats.intercept} format={pct} /></dd>
        </div>
      {/if}
      {#if stats.ecm > 0}
        <div>
          <dt>ECM</dt>
          <dd>−<StatValue value={stats.ecm} format={pct} /></dd>
        </div>
      {/if}
      {#if stats.repair > 0}
        <div>
          <dt>Repair</dt>
          <dd><StatValue value={stats.repair} />/rd</dd>
        </div>
      {/if}
    </dl>
  </section>

  <section>
    <h3>
      Crew <small>
        {snapshot.crew.length}/{ROLE_IDS.length}{snapshot.wages > 0
          ? ` · −${snapshot.wages}/j`
          : ''}
      </small>
    </h3>
    {#if snapshot.crew.length > 0}
      <ul class="plain">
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
      Hold <small class:full={used >= stats.cargoCapacity}>
        <StatValue value={used} higherIsBetter={false} />/{stats.cargoCapacity}
      </small>
    </h3>
    <ul class="hold" data-testid="hold">
      {#each gas as [id, qty] (id)}
        <li>
          <span>
            <span class="gas-dot gas-{RESOURCES[id].colour}" aria-hidden="true"></span>
            {RESOURCES[id].name}
          </span>
          <span>{qty}</span>
        </li>
      {/each}
      {#each ship.stored as module, index (`${index}:${module.type}${module.grade}`)}
        <li>
          <span class="with-icon">
            <ModuleIcon type={module.type} grade={module.grade} size={28} still />
            <span class="stack">
              <span>{moduleName(module)}</span>
              <small>{SLOT_KIND_NAMES[MODULES[module.type].slot]} · {MODULE_BULK} units</small>
            </span>
          </span>
          {#if resale}
            <button onclick={() => controller.sellModule(index)}>
              <span class="sr-only">Sell {moduleName(module)} ·</span>
              <span aria-hidden="true">Sell ·</span>
              {resale[index]}
            </button>
          {:else}
            <button class="danger" onclick={() => controller.jettison(index)}>Jettison</button>
          {/if}
        </li>
      {/each}
      {#if gas.length === 0 && ship.stored.length === 0}
        <li class="empty">Empty.</li>
      {/if}
    </ul>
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
  .slots,
  .options,
  .plain,
  .hold {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .slots > li {
    border-bottom: 1px solid var(--line);
  }
  .slots > li:last-child {
    border-bottom: 0;
  }
  .slot {
    display: grid;
    grid-template-columns: 28px 6.5rem 1fr auto;
    align-items: center;
    gap: var(--space-3);
    width: 100%;
    min-height: 3rem;
    padding: var(--space-2) 0;
    border: 0;
    border-radius: 0;
    background: none;
    text-align: left;
  }
  .slot:not(:disabled):hover {
    background: none;
  }
  .slot:not(:disabled):hover .slot-name,
  .slot[aria-pressed='true'] .slot-name {
    color: #fff;
  }
  .slot-label {
    color: var(--faint);
    font-size: 0.68rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .slot.empty .slot-name {
    color: var(--faint);
  }
  .socket {
    width: 28px;
    height: 28px;
    border: 1px dashed var(--line-strong);
    border-radius: 5px;
  }
  .spare {
    color: var(--accent);
    font-size: 0.75rem;
  }
  .drawer {
    display: grid;
    justify-items: start;
    gap: var(--space-3);
    padding: 0 0 var(--space-4) calc(28px + var(--space-3));
  }
  .detail {
    margin: 0;
    color: var(--muted);
    font-size: 0.8rem;
  }
  .drawer button {
    min-height: 2.25rem;
    padding: 0 var(--space-3);
  }
  .options {
    width: 100%;
    gap: var(--space-2);
  }
  .options li,
  .hold li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .options .stack {
    flex: 1;
  }
  .stack {
    display: grid;
    gap: 2px;
  }
  .stack small {
    font-size: 0.75rem;
  }
  .good {
    color: var(--good);
  }
  .empty {
    margin: 0;
    color: var(--faint);
    font-size: 0.85rem;
  }
  .stats {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: var(--space-4) var(--space-3);
    margin: 0;
  }
  .stats dt {
    color: var(--faint);
    font-size: 0.62rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }
  .stats dd {
    margin: 0;
  }
  .mix {
    display: flex;
    gap: 1px;
    width: 3rem;
    height: 2px;
    margin-top: var(--space-1);
  }
  .full {
    color: var(--gold);
  }
  .hold li {
    min-height: 2.75rem;
    padding: var(--space-2) 0;
    border-bottom: 1px solid var(--line);
  }
  .hold li:last-child {
    border-bottom: 0;
  }
  .hold button {
    min-height: 2.25rem;
    padding: 0 var(--space-3);
  }
  .with-icon {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }
</style>

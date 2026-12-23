<script lang="ts">
  import { flip } from 'svelte/animate';
  import { fly, scale } from 'svelte/transition';
  import { backOut, cubicOut } from 'svelte/easing';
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
    SLOT_KIND_NAMES,
    type Module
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
  /** The slot that just received a module: it rings out once. */
  let rung = $state<SlotId | null>(null);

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

  function fit(index: number, slot: SlotId) {
    controller.fitModule(index, slot);
    rung = null;
    requestAnimationFrame(() => (rung = slot));
    setTimeout(() => rung === slot && (rung = null), 900);
  }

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
  const keyOf = (m: Module | undefined) => (m ? `${m.type}${m.grade}` : 'empty');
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
  <header class="sp-head">
    <div>
      <p class="sp-kicker">Ship &amp; cargo</p>
      <h2 id="ship-title">
        {frame.name} <span class="sp-role">{frame.role}</span>
      </h2>
    </div>
    <button onclick={onClose}>Close</button>
  </header>

  <section class="sp-hero">
    <div class="sp-ship">
      <span class="sp-ship-glow" aria-hidden="true"></span>
      <ShipPreview look={ship.look} size={112} thrust label="{frame.name} hull" />
      <span class="sp-hull" aria-label="Hull {Math.round(ship.hull)} of {stats.maxHull}">
        <i style:--f={ship.hull / stats.maxHull}></i>
      </span>
    </div>
  </section>

  {#if snapshot.message}
    <p class="sp-message" role="alert" in:fly={{ y: -6, duration: 200 }}>{snapshot.message}</p>
  {/if}

  {#each [{ title: 'Systems', list: coreSlots }, { title: 'Hardpoints', list: combatSlots }] as group (group.title)}
    <h3 class="sp-heading">{group.title}</h3>
    <div class="sp-slots">
      {#each group.list as slot (slot)}
        {@const module = ship.fitted[slot]}
        <button
          class="sp-slot kind-{slotKindOf(slot)}"
          class:empty={!module}
          class:selected={selected === slot}
          class:waiting={waiting.has(slot)}
          class:rung={rung === slot}
          aria-pressed={selected === slot}
          aria-label="{label(slot)}: {module ? moduleName(module) : 'empty'}"
          data-testid="slot-{slot}"
          onclick={() => (selected = selected === slot ? null : slot)}
        >
          {#key keyOf(module)}
            <span class="sp-slot-art" in:scale={{ start: 0.4, duration: 420, easing: backOut }}>
              {#if module}
                <ModuleIcon type={module.type} grade={module.grade} size={40} still />
              {:else}
                <span class="sp-socket" aria-hidden="true">+</span>
              {/if}
            </span>
          {/key}
          <span class="sp-slot-text">
            <small>{label(slot)}</small>
            <span>{module ? moduleName(module) : 'Empty'}</span>
          </span>
          {#if waiting.has(slot)}<span class="sp-dot" aria-hidden="true"></span>{/if}
        </button>
      {/each}
      {#if group.list.length === 0}
        <p class="sp-none">This frame mounts no extra hardpoints.</p>
      {/if}
    </div>
  {/each}

  {#if selected}
    {@const slot = selected}
    {@const module = ship.fitted[slot]}
    {@const options = compatible(slot)}
    <section class="sp-drawer" in:fly={{ y: 12, duration: 260, easing: cubicOut }}>
      <header>
        <h3>{label(slot)}</h3>
        <button class="sp-x" aria-label="Close slot" onclick={() => (selected = null)}>×</button>
      </header>
      {#if module}
        <div class="sp-module">
          <ModuleIcon type={module.type} grade={module.grade} size={64} />
          <div>
            <strong>{moduleName(module)}</strong>
            <small style:color={GRADE_COLORS[module.grade]}>{GRADE_NAMES[module.grade]}</small>
            <p>{MODULES[module.type].blurb}</p>
            <ul class="chips">
              {#each moduleFacts(module) as fact (fact)}<li>{fact}</li>{/each}
            </ul>
          </div>
        </div>
        {#if !(isCoreKind(slotKindOf(slot)) && module.grade === 0)}
          <button
            class="sp-remove"
            disabled={fighting}
            onclick={() => controller.unfitModule(slot)}
          >
            {module.grade === 0 ? 'Scrap' : 'Move to hold'}
            {#if isCoreKind(slotKindOf(slot))}<small>stock part refitted</small>{/if}
          </button>
        {/if}
      {:else}
        <p class="sp-none">Empty {SLOT_KIND_NAMES[slotKindOf(slot)].toLowerCase()} slot.</p>
      {/if}
      <h4>From the hold</h4>
      {#if options.length === 0}
        <p class="sp-none">
          No spare {SLOT_KIND_NAMES[slotKindOf(slot)].toLowerCase()} modules aboard: shipyards sell them.
        </p>
      {:else}
        <ul class="sp-options">
          {#each options as { module: m, index } (index)}
            {@const changes = fitPreview(index, slot)}
            <li in:fly={{ x: 16, duration: 220, delay: 40 * index }}>
              <ModuleIcon type={m.type} grade={m.grade} size={40} still />
              <span>
                <strong>{moduleName(m)}</strong>
                <span class="sp-changes">
                  {#each changes as c (c)}<em>{c}</em>{/each}
                  {#if changes.length === 0}<em class="flat">no stat change</em>{/if}
                </span>
              </span>
              <button class="primary" disabled={fighting} onclick={() => fit(index, slot)}>
                Fit
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}

  <h3 class="sp-heading">Combat profile</h3>
  <dl class="sp-stats">
    <div>
      <dt>Hull</dt>
      <dd><StatValue value={stats.maxHull} /></dd>
    </div>
    <div>
      <dt>Attack</dt>
      <dd>
        <StatValue value={stats.attack} />
        <span class="sp-mix" aria-hidden="true">
          {#each mix as m (m.type)}
            <i
              style:--c={DAMAGE_INFO[m.type].color}
              style:flex={m.share}
              title={DAMAGE_INFO[m.type].name}
            ></i>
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

  <h3 class="sp-heading">
    Crew <span class="sp-used">{snapshot.crew.length}/{ROLE_IDS.length}</span>
    {#if snapshot.wages > 0}<small class="sp-wages">{snapshot.wages} cr per jump</small>{/if}
  </h3>
  {#if snapshot.crew.length > 0}
    <ul class="crew-list">
      {#each snapshot.crew as member (member.id)}
        <li><CrewCard {member} /></li>
      {/each}
    </ul>
  {:else}
    <p class="sp-none">No officers yet: settlements' cantinas have recruits for hire.</p>
  {/if}

  <h3 class="sp-heading">
    Hold <span class="sp-used" class:full={used >= stats.cargoCapacity}>
      <StatValue value={used} higherIsBetter={false} />/{stats.cargoCapacity}
    </span>
  </h3>
  <span class="sp-holdbar" aria-hidden="true">
    <i class="gas" style:--f={(used - ship.stored.length * MODULE_BULK) / stats.cargoCapacity}></i>
    <i class="mods" style:--f={(ship.stored.length * MODULE_BULK) / stats.cargoCapacity}></i>
  </span>
  <ul class="sp-hold" data-testid="hold">
    {#each gas as [id, qty] (id)}
      <li class="sp-gas" animate:flip={{ duration: 250 }} in:fly={{ x: 20, duration: 220 }}>
        <span class="gas-dot gas-{RESOURCES[id].colour}" aria-hidden="true"></span>
        <span><strong>{qty}</strong> {RESOURCES[id].name}</span>
      </li>
    {/each}
    {#each ship.stored as module, index (`${index}:${module.type}${module.grade}`)}
      <li
        class="sp-stored"
        animate:flip={{ duration: 250 }}
        in:fly={{ x: 20, duration: 260, easing: backOut }}
      >
        <ModuleIcon type={module.type} grade={module.grade} size={36} still />
        <span>
          <strong>{moduleName(module)}</strong>
          <small>{SLOT_KIND_NAMES[MODULES[module.type].slot]} · {MODULE_BULK} units</small>
        </span>
        {#if resale}
          <button class="primary" onclick={() => controller.sellModule(index)}>
            Sell {moduleName(module)} · {resale[index]} cr
          </button>
        {:else}
          <button class="danger" onclick={() => controller.jettison(index)}>Jettison</button>
        {/if}
      </li>
    {/each}
    {#if gas.length === 0 && ship.stored.length === 0}
      <li class="sp-none">The hold is empty.</li>
    {/if}
  </ul>
</dialog>

<style>
  .ship-panel {
    width: min(96vw, 34rem);
    max-height: 92dvh;
    padding: 0.9rem;
    border: 1px solid #58a6ff66;
    border-radius: 1rem;
    color: var(--text);
    background:
      radial-gradient(circle at 50% -10%, #1c3a6acc, transparent 55%),
      repeating-linear-gradient(90deg, #ffffff05 0 1px, transparent 1px 24px),
      repeating-linear-gradient(0deg, #ffffff05 0 1px, transparent 1px 24px), #0b1022;
    box-shadow:
      0 12px 60px #000c,
      0 0 40px #58a6ff22;
    overflow-y: auto;
  }
  .ship-panel[open] {
    animation: sp-in 0.42s var(--ease-spring);
  }
  .ship-panel::backdrop {
    background: radial-gradient(circle, #06122888, #000b);
    backdrop-filter: blur(2px);
  }
  @keyframes sp-in {
    from {
      transform: translateY(24px) scale(0.94);
      opacity: 0;
    }
  }
  .sp-head {
    display: flex;
    align-items: start;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .sp-kicker {
    margin: 0;
    color: #8fc4ff;
    font-size: 0.68rem;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }
  .sp-head h2 {
    margin: 0.1rem 0 0;
    font-size: 1.3rem;
  }
  .sp-role {
    margin-left: 0.3rem;
    padding: 0.1rem 0.45rem;
    border-radius: 99px;
    background: #58a6ff26;
    color: #a8d0ff;
    font-size: 0.7rem;
    font-weight: 600;
    vertical-align: middle;
  }
  .sp-hero {
    display: flex;
    justify-content: center;
    margin: 0.6rem 0;
  }
  .sp-ship {
    position: relative;
    display: grid;
    place-items: center;
    animation: sp-float 4s ease-in-out infinite;
  }
  .sp-ship-glow {
    position: absolute;
    inset: 12%;
    border-radius: 50%;
    background: radial-gradient(circle, #58a6ff55, transparent 70%);
    animation: sp-breathe 3s ease-in-out infinite;
  }
  @keyframes sp-float {
    50% {
      transform: translateY(-5px) rotate(1deg);
    }
  }
  @keyframes sp-breathe {
    50% {
      opacity: 0.45;
      transform: scale(1.12);
    }
  }
  .sp-hull {
    display: block;
    width: 80%;
    height: 5px;
    border-radius: 3px;
    background: #ffffff14;
    overflow: hidden;
  }
  .sp-hull i {
    display: block;
    width: calc(var(--f) * 100%);
    height: 100%;
    background: linear-gradient(90deg, #5fd38d, #b6f3c9);
    transition: width 0.5s var(--ease-spring);
  }
  .sp-message {
    margin: 0.4rem 0;
    padding: 0.4rem 0.6rem;
    border-radius: 0.5rem;
    background: #ff6a7a22;
    color: #ffb3bd;
    font-size: 0.8rem;
  }
  .sp-heading {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    margin: 0.8rem 0 0.35rem;
    color: #8fc4ff;
    font-size: 0.72rem;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .sp-slots {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr));
    gap: 0.4rem;
  }
  .sp-slot {
    position: relative;
    display: flex;
    gap: 0.45rem;
    align-items: center;
    min-height: 3.3rem;
    padding: 0.35rem 0.45rem;
    border: 1px solid #ffffff1f;
    border-radius: 0.65rem;
    background: linear-gradient(160deg, #1a2340, #10172c);
    text-align: left;
    transition:
      transform 0.18s var(--ease-spring),
      border-color 0.2s,
      box-shadow 0.2s;
  }
  .sp-slot:hover {
    transform: translateY(-2px);
    border-color: #58a6ff88;
  }
  .sp-slot:active {
    transform: scale(0.97);
  }
  .sp-slot.selected {
    border-color: #58a6ff;
    box-shadow:
      0 0 0 2px #58a6ff44,
      0 6px 18px #58a6ff33;
  }
  .sp-slot.empty {
    border-style: dashed;
    background: #0d1428;
  }
  .sp-slot.waiting {
    animation: sp-wait 1.8s ease-in-out infinite;
  }
  @keyframes sp-wait {
    50% {
      border-color: #ffd34d99;
      box-shadow: 0 0 12px #ffd34d33;
    }
  }
  .sp-slot.rung::after {
    content: '';
    position: absolute;
    inset: -2px;
    border: 2px solid #ffd34d;
    border-radius: inherit;
    animation: sp-ring 0.8s ease-out forwards;
    pointer-events: none;
  }
  @keyframes sp-ring {
    to {
      inset: -12px;
      opacity: 0;
    }
  }
  .sp-slot-art {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    flex: none;
  }
  .sp-socket {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border: 1.5px dashed #ffffff40;
    border-radius: 9px;
    color: #ffffff66;
    font-size: 1.1rem;
  }
  .sp-slot-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
    font-size: 0.78rem;
    line-height: 1.2;
  }
  .sp-slot-text small {
    color: var(--muted);
    font-size: 0.62rem;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .sp-dot {
    position: absolute;
    top: 0.3rem;
    right: 0.35rem;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #ffd34d;
    box-shadow: 0 0 8px #ffd34d;
  }
  .sp-none {
    margin: 0.2rem 0;
    color: var(--muted);
    font-size: 0.78rem;
  }
  .sp-drawer {
    margin-top: 0.6rem;
    padding: 0.6rem;
    border: 1px solid #58a6ff55;
    border-radius: 0.8rem;
    background: #0f1830;
    box-shadow: inset 0 0 30px #58a6ff14;
  }
  .sp-drawer header {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .sp-drawer h3,
  .sp-drawer h4 {
    margin: 0;
    font-size: 0.85rem;
  }
  .sp-drawer h4 {
    margin-top: 0.6rem;
    color: var(--muted);
    font-size: 0.7rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }
  .sp-x {
    padding: 0 0.5rem;
    font-size: 1.1rem;
  }
  .sp-module {
    display: flex;
    gap: 0.6rem;
    margin-top: 0.4rem;
  }
  .sp-module strong {
    display: block;
  }
  .sp-module small {
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .sp-module p {
    margin: 0.15rem 0 0.3rem;
    color: var(--muted);
    font-size: 0.76rem;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .chips li {
    padding: 0.08rem 0.4rem;
    border-radius: 99px;
    background: #ffffff12;
    font-size: 0.68rem;
  }
  .sp-remove {
    margin-top: 0.5rem;
  }
  .sp-remove small {
    margin-left: 0.3rem;
    color: var(--muted);
  }
  .sp-options,
  .sp-hold {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    margin: 0.3rem 0 0;
    padding: 0;
    list-style: none;
  }
  .sp-options li,
  .sp-hold li {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    padding: 0.3rem 0.4rem;
    border-radius: 0.55rem;
    background: #ffffff08;
  }
  .sp-options li > span,
  .sp-hold li > span {
    flex: 1;
    min-width: 0;
    font-size: 0.8rem;
  }
  .sp-hold small {
    display: block;
    color: var(--muted);
    font-size: 0.66rem;
  }
  .sp-changes {
    display: flex;
    flex-wrap: wrap;
    gap: 0.2rem;
    margin-top: 0.15rem;
  }
  .sp-changes em {
    padding: 0 0.35rem;
    border-radius: 99px;
    background: #5fd38d1f;
    color: #a9f0c4;
    font-size: 0.64rem;
    font-style: normal;
  }
  .sp-changes em.flat {
    background: #ffffff10;
    color: var(--muted);
  }
  .sp-stats {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(6.2rem, 1fr));
    gap: 0.3rem;
    margin: 0;
  }
  .sp-stats div {
    padding: 0.3rem 0.45rem;
    border-radius: 0.5rem;
    background: #ffffff0a;
  }
  .sp-stats dt {
    color: var(--muted);
    font-size: 0.62rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .sp-stats dd {
    margin: 0;
    font-size: 0.95rem;
    font-weight: 700;
  }
  .sp-mix {
    display: flex;
    height: 3px;
    margin-top: 0.2rem;
    border-radius: 2px;
    overflow: hidden;
    background: #ffffff10;
  }
  .sp-mix i {
    background: var(--c);
    transition: flex 0.4s;
  }
  .sp-used {
    color: var(--text);
    letter-spacing: 0;
  }
  .sp-wages {
    margin-left: auto;
    color: var(--muted);
    font-weight: 400;
    letter-spacing: 0;
    text-transform: none;
  }
  .sp-used.full {
    color: var(--bad);
  }
  .sp-holdbar {
    display: flex;
    height: 6px;
    border-radius: 3px;
    background: #ffffff12;
    overflow: hidden;
  }
  .sp-holdbar i {
    width: calc(var(--f) * 100%);
    transition: width 0.45s var(--ease-spring);
  }
  .sp-holdbar .gas {
    background: linear-gradient(90deg, #5ad1ff, #7af0c0);
  }
  .sp-holdbar .mods {
    background: repeating-linear-gradient(45deg, #ffd34d 0 4px, #c9a238 4px 8px);
  }
  .sp-gas .gas-dot {
    flex: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .sp-ship,
    .sp-ship-glow,
    .sp-slot.waiting {
      animation: none;
    }
  }
</style>

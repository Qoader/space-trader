<script lang="ts">
  import { fmt, pct } from './format';
  import type { GameController } from '../app/gameController';
  import type { Encounter } from '../domain/travel/encounters';
  import { RESOURCES } from '../domain/economy/resources';
  import type { Foe } from '../domain/travel/foes';
  import type { Ship, ShipStats } from '../domain/ship/ship';
  import FoeScan from './FoeScan.svelte';
  import type { FactionView } from '../app/snapshot';
  import { EXTORTION_SHARE, yieldChance } from '../domain/travel/intel';

  let {
    encounter,
    credits,
    controller,
    foe,
    ship,
    stats,
    factions
  }: {
    encounter: Encounter;
    credits: number;
    controller: GameController;
    foe: Foe | null;
    ship: Ship;
    stats: ShipStats;
    factions: FactionView[];
  } = $props();
  let dialog: HTMLDialogElement;

  $effect(() => {
    if (!dialog.open) dialog.showModal();
  });

  const TITLES: Record<Encounter['kind'], string> = {
    pirates: 'Pirates',
    derelict: 'Derelict',
    storm: 'Ion storm',
    beacon: 'Distress beacon',
    patrol: 'Patrol',
    wanted: 'Wanted',
    skirmish: 'Skirmish',
    vessel: 'Merchant',
    reprisal: 'Hunters',
    hunter: 'Bounty hunter'
  };
  const VESSEL_KINDS = { freighter: 'Freighter', courier: 'Courier' } as const;
  const owner = $derived(
    encounter.kind === 'vessel' && encounter.vessel.factionId
      ? factions.find((f) => f.id === (encounter.vessel.factionId as string))
      : undefined
  );
</script>

<dialog
  bind:this={dialog}
  class="encounter"
  aria-labelledby="encounter-title"
  oncancel={(e) => e.preventDefault()}
>
  <h2 id="encounter-title">
    {encounter.kind === 'vessel' ? encounter.vessel.name : TITLES[encounter.kind]}
  </h2>

  {#if encounter.kind === 'vessel'}
    {@const vessel = encounter.vessel}
    <dl class="facts">
      <div>
        <dt>
          {vessel.escorted
            ? `Escorted ${VESSEL_KINDS[vessel.kind].toLowerCase()}`
            : VESSEL_KINDS[vessel.kind]}
        </dt>
        <dd class={owner ? `standing-${owner.standing.id}` : ''}>
          {#if owner}
            {`${owner.name} · `}<span class="standing">{owner.standing.name}</span>
          {:else}
            {vessel.factionName ?? 'Independent'}
          {/if}
        </dd>
      </div>
      <div>
        <dt>Purse</dt>
        <dd class="gold">{fmt(vessel.purse)}</dd>
      </div>
      {#if vessel.cargo}
        {@const info = RESOURCES[vessel.cargo]}
        <div>
          <dt>Cargo</dt>
          <dd>
            <span class="gas-dot gas-{info.colour}" aria-hidden="true"></span>{vessel.qty}
            {info.name}
          </dd>
        </div>
      {/if}
    </dl>
    {#if foe}<FoeScan {foe} {ship} {stats} />{/if}
    {@const yields = foe ? yieldChance(ship, foe) : 0}
    <div class="actions">
      <button onclick={() => controller.resolveEncounter('refuse')}>Let pass</button>
      <button disabled={yields === 0} onclick={() => controller.extortVessel()}>
        Demand {fmt(vessel.purse * EXTORTION_SHARE)}
        <small>{pct(yields)}</small>
      </button>
      <button class="danger" onclick={() => controller.resolveEncounter('accept')}>Attack</button>
    </div>
  {:else if encounter.kind === 'reprisal'}
    {@const hunter = factions.find((f) => f.id === encounter.factionId)}
    <dl class="facts">
      <div>
        <dt>Faction</dt>
        <dd class={hunter ? `standing-${hunter.standing.id}` : ''}>
          {#if hunter}
            {`${hunter.name} · `}<span class="standing">{hunter.standing.name}</span>
          {:else}
            {encounter.factionName}
          {/if}
        </dd>
      </div>
      <div>
        <dt>Bounty</dt>
        <dd>{fmt(encounter.bounty)}</dd>
      </div>
      <div>
        <dt>Escape</dt>
        <dd>{pct(encounter.escape)}</dd>
      </div>
    </dl>
    {#if foe}<FoeScan {foe} {ship} {stats} />{/if}
    <div class="actions">
      <button onclick={() => controller.resolveEncounter('refuse')}>Run</button>
      <button class="primary" onclick={() => controller.resolveEncounter('accept')}>Fight</button>
    </div>
  {:else if encounter.kind === 'hunter'}
    <dl class="facts">
      <div>
        <dt>Hunter</dt>
        <dd>{encounter.name}</dd>
      </div>
      <div>
        <dt>Bounty</dt>
        <dd>{fmt(encounter.bounty)}</dd>
      </div>
      <div>
        <dt>Escape</dt>
        <dd>{pct(encounter.escape)}</dd>
      </div>
    </dl>
    {#if foe}<FoeScan {foe} {ship} {stats} />{/if}
    <div class="actions">
      <button onclick={() => controller.resolveEncounter('refuse')}>Run</button>
      <button class="primary" onclick={() => controller.resolveEncounter('accept')}>Fight</button>
    </div>
  {:else if encounter.kind === 'pirates'}
    <dl class="facts">
      <div>
        <dt>Demand</dt>
        <dd>{fmt(encounter.demand)}</dd>
      </div>
      <div>
        <dt>Bounty</dt>
        <dd>{fmt(encounter.bounty)}</dd>
      </div>
    </dl>
    {#if foe}<FoeScan {foe} {ship} {stats} />{/if}
    <div class="actions">
      <button onclick={() => controller.resolveEncounter('accept')}>
        {credits < encounter.demand ? 'Surrender all' : `Pay ${fmt(encounter.demand)}`}
      </button>
      <button class="primary" onclick={() => controller.resolveEncounter('refuse')}>Fight</button>
    </div>
  {:else if encounter.kind === 'derelict'}
    {@const info = RESOURCES[encounter.resource]}
    <dl class="facts">
      <div>
        <dt>Cargo</dt>
        <dd>
          <span class="gas-dot gas-{info.colour}" aria-hidden="true"></span>{encounter.qty}
          {info.name}
        </dd>
      </div>
      <div>
        <dt>Reactor</dt>
        <dd class="bad">{pct(encounter.risk)}</dd>
      </div>
    </dl>
    <div class="actions">
      <button onclick={() => controller.resolveEncounter('refuse')}>Leave</button>
      <button class="primary" onclick={() => controller.resolveEncounter('accept')}>Salvage</button>
    </div>
  {:else if encounter.kind === 'storm'}
    <div class="actions">
      <button class="primary" onclick={() => controller.resolveEncounter('accept')}>Brace</button>
    </div>
  {:else if encounter.kind === 'wanted'}
    <dl class="facts">
      <div>
        <dt>Target</dt>
        <dd>{encounter.target}</dd>
      </div>
      <div>
        <dt>Bounty</dt>
        <dd>{fmt(encounter.reward)}</dd>
      </div>
    </dl>
    {#if foe}<FoeScan {foe} {ship} {stats} />{/if}
    <div class="actions">
      <button onclick={() => controller.resolveEncounter('refuse')}>Not now</button>
      <button class="primary" onclick={() => controller.resolveEncounter('accept')}>Fight</button>
    </div>
  {:else if encounter.kind === 'skirmish'}
    <dl class="facts">
      <div>
        <dt>Ally</dt>
        <dd>{encounter.allyName}</dd>
      </div>
      <div>
        <dt>Enemy</dt>
        <dd>{encounter.enemyName}</dd>
      </div>
      <div>
        <dt>Reward</dt>
        <dd>{fmt(encounter.reward)}</dd>
      </div>
    </dl>
    {#if foe}<FoeScan {foe} {ship} {stats} />{/if}
    <div class="actions">
      <button onclick={() => controller.resolveEncounter('refuse')}>Slip away</button>
      <button class="primary" onclick={() => controller.resolveEncounter('accept')}>Join</button>
    </div>
  {:else if encounter.kind === 'patrol'}
    <dl class="facts">
      <div>
        <dt>Faction</dt>
        <dd>{encounter.factionName}</dd>
      </div>
      <div>
        <dt>Fine</dt>
        <dd>{fmt(encounter.fine)}</dd>
      </div>
    </dl>
    {#if foe}<FoeScan {foe} {ship} {stats} />{/if}
    <div class="actions">
      <button onclick={() => controller.resolveEncounter('accept')}>
        {credits < encounter.fine ? 'Surrender all' : `Pay ${fmt(encounter.fine)}`}
      </button>
      <button class="primary" onclick={() => controller.resolveEncounter('refuse')}>Resist</button>
    </div>
  {:else}
    <dl class="facts">
      <div>
        <dt>Reward</dt>
        <dd>~{fmt(encounter.reward)}</dd>
      </div>
      <div>
        <dt>Trap</dt>
        <dd class="bad">{pct(encounter.risk)}</dd>
      </div>
    </dl>
    <div class="actions">
      <button onclick={() => controller.resolveEncounter('refuse')}>Fly on</button>
      <button class="primary" onclick={() => controller.resolveEncounter('accept')}>Answer</button>
    </div>
  {/if}
</dialog>

<style>
  h2 {
    margin-bottom: var(--space-4);
  }
  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3) var(--space-6);
    margin: 0;
  }
  .facts dt {
    color: var(--faint);
    font-size: 0.62rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }
  .facts dd {
    margin: 0;
  }
  .actions {
    display: flex;
    gap: var(--space-2);
    margin-top: var(--space-5);
  }
  .actions button {
    flex: 1;
  }
  .actions small {
    margin-left: var(--space-1);
    opacity: 0.6;
    font-weight: 400;
  }
</style>

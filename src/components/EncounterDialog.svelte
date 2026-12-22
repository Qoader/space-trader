<script lang="ts">
  import type { GameController } from '../app/gameController';
  import type { Encounter } from '../domain/travel/encounters';
  import { RESOURCES } from '../domain/economy/resources';
  import type { Foe } from '../domain/travel/combat';
  import type { Ship, ShipStats } from '../domain/ship/ship';
  import FoeScan from './FoeScan.svelte';

  let {
    encounter,
    credits,
    controller,
    foe,
    ship,
    stats
  }: {
    encounter: Encounter;
    credits: number;
    controller: GameController;
    foe: Foe | null;
    ship: Ship;
    stats: ShipStats;
  } = $props();
  let dialog: HTMLDialogElement;

  $effect(() => {
    if (!dialog.open) dialog.showModal();
  });

  const pct = (p: number) => `${Math.round(p * 100)}%`;
  const ICONS: Record<Encounter['kind'], string> = {
    pirates: '☠',
    derelict: '⚙',
    storm: '⚡',
    beacon: '◉',
    patrol: '⚑',
    wanted: '☠',
    skirmish: '⚔'
  };
  const TITLES: Record<Encounter['kind'], string> = {
    pirates: 'Pirates!',
    derelict: 'Derelict freighter',
    storm: 'Ion storm',
    beacon: 'Distress beacon',
    patrol: 'Faction patrol',
    wanted: 'Wanted captain',
    skirmish: 'Border skirmish'
  };
</script>

<dialog
  bind:this={dialog}
  class="encounter encounter-{encounter.kind}"
  aria-labelledby="encounter-title"
  oncancel={(e) => e.preventDefault()}
>
  <div class="encounter-art" aria-hidden="true">
    <span class="encounter-ring"></span>
    <span class="encounter-ring delay"></span>
    <span class="encounter-icon">{ICONS[encounter.kind]}</span>
  </div>
  <p class="encounter-kicker">Out of the jump</p>
  <h2 id="encounter-title">{TITLES[encounter.kind]}</h2>

  {#if encounter.kind === 'pirates'}
    <p>
      A raider pack locks weapons on you. <em>
        “Hand over {encounter.demand} cr and nobody gets hurt.”
      </em>
    </p>
    {#if foe}<FoeScan {foe} {ship} {stats} />{/if}
    <div class="encounter-actions">
      <button
        disabled={credits < encounter.demand}
        onclick={() => controller.resolveEncounter('accept')}
      >
        Pay {encounter.demand} cr
      </button>
      <button class="primary danger" onclick={() => controller.resolveEncounter('refuse')}>
        ⚔ Fight <small>bounty {encounter.bounty} cr</small>
      </button>
    </div>
  {:else if encounter.kind === 'derelict'}
    {@const info = RESOURCES[encounter.resource]}
    <p>
      A drifting hulk, its hold still sealed: <strong>{encounter.qty} {info.name}</strong>. The
      reactor flickers ({pct(encounter.risk)} chance it blows).
    </p>
    <div class="encounter-actions">
      <button onclick={() => controller.resolveEncounter('refuse')}>Leave it</button>
      <button class="primary" onclick={() => controller.resolveEncounter('accept')}>Salvage</button>
    </div>
  {:else if encounter.kind === 'storm'}
    <p>You dropped out of the jump into an ion storm front. Lightning crawls over the hull.</p>
    <div class="encounter-actions">
      <button class="primary danger" onclick={() => controller.resolveEncounter('accept')}>
        Brace!
      </button>
    </div>
  {:else if encounter.kind === 'wanted'}
    <p>
      Your sensors lock onto a familiar hull: <strong>{encounter.target}</strong>, the pirate with a {encounter.reward.toLocaleString(
        'en-US'
      )} cr price on their head. They will not run.
    </p>
    {#if foe}<FoeScan {foe} {ship} {stats} />{/if}
    <div class="encounter-actions">
      <button onclick={() => controller.resolveEncounter('refuse')}>Not now</button>
      <button class="primary danger" onclick={() => controller.resolveEncounter('accept')}>
        ⚔ Claim the bounty <small>{encounter.reward.toLocaleString('en-US')} cr</small>
      </button>
    </div>
  {:else if encounter.kind === 'skirmish'}
    <p>
      Tracer fire lights the jump point: a <strong>{encounter.allyName}</strong> patrol is pinned
      down by a <strong>{encounter.enemyName}</strong> raider.
      <em>“Any ship, any flag: help us and the reward is yours!”</em>
    </p>
    {#if foe}<FoeScan {foe} {ship} {stats} />{/if}
    <div class="encounter-actions">
      <button onclick={() => controller.resolveEncounter('refuse')}>Slip away</button>
      <button class="primary danger" onclick={() => controller.resolveEncounter('accept')}>
        ⚔ Join the fight <small>{encounter.reward.toLocaleString('en-US')} cr · standing +</small>
      </button>
    </div>
  {:else if encounter.kind === 'patrol'}
    <p>
      A {encounter.factionName} cutter hails you.
      <em>
        “Your record here is poor, captain. Pay a {encounter.fine} cr fine, or we impound your ship.”
      </em>
    </p>
    {#if foe}<FoeScan {foe} {ship} {stats} />{/if}
    <div class="encounter-actions">
      <button
        disabled={credits < encounter.fine}
        onclick={() => controller.resolveEncounter('accept')}
      >
        Pay {encounter.fine} cr <small>standing +</small>
      </button>
      <button class="primary danger" onclick={() => controller.resolveEncounter('refuse')}>
        ⚔ Resist <small>standing −</small>
      </button>
    </div>
  {:else}
    <p>
      A faint call for help, looping on an old frequency. A rescue pays, but raiders like to bait
      traps ({pct(encounter.risk)} risk).
    </p>
    <div class="encounter-actions">
      <button onclick={() => controller.resolveEncounter('refuse')}>Fly on</button>
      <button class="primary" onclick={() => controller.resolveEncounter('accept')}>
        Answer <small>~{encounter.reward} cr</small>
      </button>
    </div>
  {/if}
</dialog>

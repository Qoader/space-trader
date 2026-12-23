<script lang="ts">
  import type { GameController } from '../app/gameController';
  import type { GameSnapshot } from '../app/snapshot';
  import { STAR_TYPE_INFO } from '../domain/world/stars';
  import type { StarSystem } from '../domain/world/system';
  import { RESOURCES } from '../domain/economy/resources';

  let { snapshot, controller }: { snapshot: GameSnapshot; controller: GameController } = $props();
  const starLabel = (system: StarSystem) =>
    `${STAR_TYPE_INFO[system.starType].name}${system.companion ? ' pair' : ''}`;
  const fmt = (n: number) => n.toLocaleString('en-US');
</script>

{#if snapshot.jumpingTo}
  <section class="jump" aria-label="Jump">
    <h2>{snapshot.jumpingTo}</h2>
    <p class="meta">Jumping</p>
  </section>
{:else if snapshot.selectedJump}
  {@const target = snapshot.selectedJump}
  {@const name = snapshot.selectedScanned ? target.system.name : 'Unknown system'}
  <section class="jump" aria-label="Jump">
    <div class="head">
      <h2>{name}</h2>
      <span class="meta">{target.distance.toFixed(1)} ly</span>
    </div>
    {#if snapshot.selectedScanned}
      <p class="meta">
        {starLabel(target.system) +
          (snapshot.selectedBlackHole ? '' : ` · ${target.system.planets.length} planets`)}
      </p>
    {/if}
    <ul class="facts">
      {#if snapshot.selectedFaction}
        {@const f = snapshot.selectedFaction}
        <li class="standing-{f.standing.id}">
          <i class="dot" style:background={f.color} aria-hidden="true"></i>
          {f.name}
          <span class="standing">{f.standing.name}</span>
          {#if !f.same && f.relation === 'war'}<span class="bad">War</span>
          {:else if !f.same && f.relation === 'pact'}<span class="good">Pact</span>{/if}
          {#if f.hostile}<span class="bad">Banned</span>{/if}
        </li>
      {:else if snapshot.selectedSpace && snapshot.selectedSpace.kind !== 'territory'}
        {@const space = snapshot.selectedSpace}
        <li>
          {space.kind === 'independent' ? 'Lawless' : 'Unclaimed'}
          <span class="bad">Piracy {Math.round(space.piracy * 100)}%</span>
        </li>
      {/if}
      {#if snapshot.selectedContact}
        <li>
          First contact <span class="gold">+{fmt(snapshot.selectedContact.credits)}</span>
        </li>
      {/if}
      {#if snapshot.selectedPrices}
        <li aria-label="Known prices">
          {#each snapshot.selectedPrices as price (price.colour)}
            <span class="price">
              <span class="gas-dot gas-{price.colour}" aria-hidden="true"></span>{price.sell}
            </span>
          {/each}
        </li>
      {/if}
      {#each snapshot.bounties.filter((b) => b.systemId === target.system.id) as bounty (bounty.id)}
        <li class="bad">{bounty.target} · {fmt(bounty.reward)} · {bounty.jumpsLeft}j</li>
      {/each}
      {#if snapshot.selectedBlackHole}
        {@const hole = snapshot.selectedBlackHole}
        <li class="violet">
          Twin{hole.twinName ? ` ${hole.twinName}` : ''} · {fmt(hole.distance)} ly
        </li>
      {/if}
      {#if snapshot.selectedAnomaly}
        <li class="violet">Anomaly</li>
      {/if}
      {#each snapshot.contracts.filter((c) => c.toSystemId === target.system.id) as contract (contract.id)}
        <li class="contract">
          {contract.qty}
          {RESOURCES[contract.resource].name} · {fmt(contract.reward)} · {contract.jumpsLeft}j
        </li>
      {/each}
      {#if snapshot.ship.hull / snapshot.stats.maxHull < 0.35}
        <li class="bad">Hull {Math.round((snapshot.ship.hull / snapshot.stats.maxHull) * 100)}%</li>
      {/if}
    </ul>
    <div class="buttons">
      <button onclick={() => controller.selectSystem(null)}>Cancel</button>
      {#if target.inRange}
        <button class="primary" onclick={() => controller.jumpTo(target.system.id)}>
          Jump to {name}
        </button>
      {:else if snapshot.selectedRoute}
        <button
          class="primary"
          onclick={() => controller.jumpTo(snapshot.selectedRoute!.next.id)}
          aria-label="Jump toward {name}: {snapshot.selectedRoute.hops} jumps, next {snapshot
            .selectedRoute.next.name}"
        >
          Jump toward · {snapshot.selectedRoute.hops}
        </button>
      {:else}
        <button class="primary" disabled>Out of range</button>
      {/if}
    </div>
  </section>
{/if}

<style>
  /* Kept low and short on a phone: the middle of the map stays free to tap and zoom. */
  .jump {
    position: absolute;
    left: var(--space-4);
    right: var(--space-4);
    bottom: calc(4.75rem + env(safe-area-inset-bottom));
    max-width: 26rem;
    max-height: 32dvh;
    margin: 0 auto;
    padding: var(--space-4);
    overflow: auto;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
  }
  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
  }
  h2 {
    margin: 0;
    font-size: 1rem;
    font-weight: 600;
  }
  .meta {
    margin: 2px 0 0;
    color: var(--muted);
    font-size: 0.78rem;
  }
  .facts {
    display: grid;
    gap: var(--space-1);
    margin: var(--space-3) 0 0;
    padding: 0;
    list-style: none;
    font-size: 0.82rem;
  }
  .facts:empty {
    display: none;
  }
  .facts li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
  }
  .standing {
    color: var(--muted);
  }
  .standing-hostile .standing,
  .standing-wary .standing,
  .bad {
    color: var(--bad);
  }
  .standing-friendly .standing,
  .standing-honoured .standing,
  .standing-allied .standing,
  .good {
    color: var(--good);
  }
  .gold {
    color: var(--gold);
  }
  .violet {
    color: var(--frontier);
  }
  .contract {
    color: var(--contract);
  }
  .price .gas-dot {
    width: 6px;
    height: 6px;
    margin-right: var(--space-1);
  }
  .buttons {
    display: flex;
    gap: var(--space-2);
    margin-top: var(--space-4);
  }
  .buttons .primary {
    flex: 1;
  }
</style>

<script lang="ts">
  import type { GameController } from '../app/gameController';
  import type { GameSnapshot } from '../app/snapshot';
  import { RESOURCES } from '../domain/economy/resources';

  let { snapshot, controller }: { snapshot: GameSnapshot; controller: GameController } = $props();
  const fmt = (n: number) => n.toLocaleString('en-US');
</script>

{#if snapshot.jumpingTo}
  <section class="jump" aria-label="Jump">
    <h2>{snapshot.jumpingTo}</h2>
    <p class="meta">Jumping</p>
  </section>
{:else if snapshot.selection}
  {@const target = snapshot.selection}
  <section class="jump" aria-label="Jump">
    <div class="head">
      <h2>{target.name}</h2>
      <span class="meta">{target.distance.toFixed(1)} ly</span>
    </div>
    {#if target.description}
      <p class="meta">{target.description}</p>
    {/if}
    <ul class="facts">
      {#if target.faction}
        {@const f = target.faction}
        <li class="standing-{f.standing.id}">
          <i class="dot" style:background={f.color} aria-hidden="true"></i>
          {f.name}
          <span class="standing">{f.standing.name}</span>
          {#if !f.same && f.relation === 'war'}<span class="bad">War</span>
          {:else if !f.same && f.relation === 'pact'}<span class="good">Pact</span>{/if}
          {#if f.hostile}<span class="bad">Banned</span>{/if}
        </li>
      {:else if target.space && target.space.kind !== 'territory'}
        {@const space = target.space}
        <li>
          {space.kind === 'independent' ? 'Lawless' : 'Unclaimed'}
          <span class="bad">Piracy {Math.round(space.piracy * 100)}%</span>
        </li>
      {/if}
      {#if target.contact}
        <li>
          First contact <span class="gold">+{fmt(target.contact.credits)}</span>
        </li>
      {/if}
      {#if target.prices}
        <li aria-label="Known prices">
          {#each target.prices as price (price.colour)}
            <span class="price">
              <span class="gas-dot gas-{price.colour}" aria-hidden="true"></span>{price.sell}
            </span>
          {/each}
        </li>
      {/if}
      {#each snapshot.bounties.filter((b) => b.systemId === target.id) as bounty (bounty.id)}
        <li class="bad">{bounty.target} · {fmt(bounty.reward)} · {bounty.jumpsLeft}j</li>
      {/each}
      {#if target.blackHole}
        {@const hole = target.blackHole}
        <li class="violet">
          Twin{hole.twinName ? ` ${hole.twinName}` : ''} · {fmt(hole.distance)} ly
        </li>
      {/if}
      {#each snapshot.contracts.filter((c) => c.toSystemId === target.id) as contract (contract.id)}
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
        <button class="primary" onclick={() => controller.jumpTo(target.id)}>
          Jump to {target.name}
        </button>
      {:else if target.route}
        {@const route = target.route}
        <button
          class="primary"
          onclick={() => controller.jumpTo(route.next.id)}
          aria-label="Jump toward {target.name}: {route.hops} jumps, next {route.next.name}"
        >
          Jump toward · {route.hops}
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

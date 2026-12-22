<script lang="ts">
  import type { GameController } from '../app/gameController';
  import type { GameSnapshot } from '../app/snapshot';
  import { STAR_TYPE_INFO } from '../domain/world/stars';
  import type { StarSystem } from '../domain/world/system';
  import { RESOURCES } from '../domain/economy/resources';

  let { snapshot, controller }: { snapshot: GameSnapshot; controller: GameController } = $props();
  const starLabel = (system: StarSystem) =>
    `${STAR_TYPE_INFO[system.starType].name}${system.companion ? ' pair' : ''}`;
</script>

{#if snapshot.jumpingTo}
  <section class="sheet jump-panel" aria-label="Jump">
    <h2>Jumping to {snapshot.jumpingTo}…</h2>
  </section>
{:else if snapshot.selectedJump}
  {@const target = snapshot.selectedJump}
  {@const name = snapshot.selectedScanned ? target.system.name : 'Unknown system'}
  <section class="sheet jump-panel" aria-label="Jump">
    <h2>{name}</h2>
    <p>
      {target.distance.toFixed(1)} ly{#if snapshot.selectedScanned}
        · {starLabel(target.system)}{#if !snapshot.selectedBlackHole}
          · {target.system.planets.length} planets{/if}{/if}
    </p>
    {#if snapshot.selectedFaction}
      {@const f = snapshot.selectedFaction}
      <p class="jump-faction standing-{f.standing.id}" style:--faction={f.color}>
        <span class="faction-flag" aria-hidden="true">{f.ethosIcon}</span>
        {#if f.capital}<span class="capital-tag">♛ Capital</span>{/if}
        {f.name} · <strong>{f.standing.name}</strong>
        {#if !f.same && f.relation === 'war'}<span class="relation war">
            at war with {snapshot.faction?.name}
          </span>
        {:else if !f.same && f.relation === 'pact'}<span class="relation pact">
            pact with {snapshot.faction?.name}
          </span>{/if}
        {#if f.hostile}<span class="relation war">bans you</span>{/if}
      </p>
    {:else if snapshot.selectedSpace && snapshot.selectedSpace.kind !== 'territory'}
      {@const space = snapshot.selectedSpace}
      <p class="jump-space space-{space.kind}">
        <span class="space-icon" aria-hidden="true">
          {space.kind === 'independent' ? '☠' : space.kind === 'void' ? '◌' : '⚑'}
        </span>
        {space.label}
        <span class="relation war">pirates {Math.round(space.piracy * 100)}%</span>
      </p>
    {/if}
    {#if snapshot.selectedContact}
      {@const c = snapshot.selectedContact}
      <p class="contact-preview" style:--faction={c.color}>
        <span class="contact-spark" aria-hidden="true">✶</span>
        First contact with the {c.name}: <strong>+{c.credits.toLocaleString('en-US')} cr</strong>
      </p>
    {/if}
    {#if snapshot.selectedPrices}
      <p class="jump-prices" aria-label="Known prices">
        Pays
        {#each snapshot.selectedPrices as price, i (price.colour)}
          <span class="price-pill" class:top={i === 0}>
            <span class="gas-dot gas-{price.colour}" aria-hidden="true"></span>{price.sell}
          </span>
        {/each}
        <small>per T1</small>
      </p>
    {:else if snapshot.selectedScanned && target.system.planets.some((p) => p.civilization || p.moons.some((m) => m.civilization))}
      <p class="jump-prices unknown">Inhabited · dock there to learn its prices</p>
    {/if}
    {#each snapshot.bounties.filter((b) => b.systemId === target.system.id) as bounty (bounty.id)}
      <p class="jump-bounty">
        ☠ {bounty.target} hides here · {bounty.reward.toLocaleString('en-US')} cr · {bounty.jumpsLeft}
        jumps left
      </p>
    {/each}
    {#if snapshot.selectedBlackHole}
      {@const hole = snapshot.selectedBlackHole}
      <p class="jump-anomaly">
        ◉ Its twin lies {hole.distance.toLocaleString('en-US')} ly away{hole.twinName
          ? `: ${hole.twinName}`
          : ''}. Dive in to cross, dive again to return.
      </p>
    {/if}
    {#if snapshot.selectedAnomaly}
      <p class="jump-anomaly">✺ Sensor echo: an unclaimed anomaly. Be the first to visit.</p>
    {/if}
    {#each snapshot.contracts.filter((c) => c.toSystemId === target.system.id) as contract (contract.id)}
      <p class="jump-contract">
        ▣ Deliver {contract.qty}
        {RESOURCES[contract.resource].name} here · {contract.reward} cr · {contract.jumpsLeft} jumps left
      </p>
    {/each}
    {#if snapshot.ship.hull / snapshot.stats.maxHull < 0.35}
      <p class="jump-warning">
        ⚠ Hull {Math.round((snapshot.ship.hull / snapshot.stats.maxHull) * 100)}%: a storm or
        pirates could disable you. Repair at a shipyard.
      </p>
    {/if}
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
        Jump toward {name}
        <small class="route-hops">{snapshot.selectedRoute.hops} jumps</small>
      </button>
    {:else}
      <button class="primary" disabled>Out of range</button>
    {/if}
    <button onclick={() => controller.selectSystem(null)}>Cancel</button>
  </section>
{/if}

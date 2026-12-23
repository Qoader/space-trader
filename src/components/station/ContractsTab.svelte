<script lang="ts">
  import type { GameController } from '../../app/gameController';
  import type { GameSnapshot } from '../../app/snapshot';
  import { RESOURCES } from '../../domain/economy/resources';
  import { cargoOf } from '../../domain/ship/ship';
  import { BOUNTY_SLOTS } from '../../domain/travel/bounties';

  /** The notice board: bounties and contracts posted here, and the contracts under way. */
  let { snapshot, controller }: { snapshot: GameSnapshot; controller: GameController } = $props();

  const slots = $derived(snapshot.career.contractSlots);
  const full = $derived(snapshot.contracts.length >= slots);
  const fmt = (n: number) => n.toLocaleString('en-US');
</script>

{#if snapshot.bountyOffers.length > 0}
  <h3>Bounties</h3>
  <ul class="rows">
    {#each snapshot.bountyOffers as bounty (bounty.id)}
      <li>
        <span class="stack">
          <span>{bounty.target}</span>
          <small>{bounty.systemName} · {bounty.jumpsLeft}j · {bounty.factionName}</small>
        </span>
        <button
          disabled={snapshot.bounties.length >= BOUNTY_SLOTS}
          onclick={() => controller.acceptBounty(bounty.id)}
          aria-label="Hunt {bounty.target} for {bounty.reward} cr"
        >
          Hunt · {fmt(bounty.reward)}
        </button>
      </li>
    {/each}
  </ul>
{/if}
<h3>Posted</h3>
{#if snapshot.offers.length === 0}
  <p class="empty">None.</p>
{:else}
  <ul class="rows">
    {#each snapshot.offers as offer (offer.id)}
      {@const info = RESOURCES[offer.resource]}
      <li>
        <span class="stack">
          <span>
            <span class="gas-dot gas-{info.colour}" aria-hidden="true"></span>
            {offer.qty}
            {info.name} → {offer.toName}
          </span>
          <small>
            {`${offer.hops} ${offer.hops === 1 ? 'jump' : 'jumps'} · ${offer.jumpsLeft}j limit`}{#if offer.rush}
              · <span class="gold">Rush</span>{/if}
          </small>
        </span>
        <button
          disabled={full}
          aria-label="Accept contract: {offer.qty} {info.name} to {offer.toName}"
          onclick={() => controller.acceptContract(offer.id)}
        >
          Accept · {fmt(offer.reward)}
        </button>
      </li>
    {/each}
  </ul>
{/if}
<h3>Under way ({snapshot.contracts.length}/{slots})</h3>
{#if snapshot.contracts.length === 0}
  <p class="empty">None.</p>
{:else}
  <ul class="rows">
    {#each snapshot.contracts as contract (contract.id)}
      {@const info = RESOURCES[contract.resource]}
      <li>
        <span class="stack">
          <span>
            <span class="gas-dot gas-{info.colour}" aria-hidden="true"></span>
            {contract.qty}
            {info.name} → {contract.toName}
          </span>
          <small>
            <span class:bad={contract.jumpsLeft <= 1}>{contract.jumpsLeft}j left</span>
            · {cargoOf(snapshot.ship, contract.resource)}/{contract.qty} aboard
          </small>
        </span>
        <span class="gold">{fmt(contract.reward)}</span>
      </li>
    {/each}
  </ul>
{/if}

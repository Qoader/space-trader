<script lang="ts">
  import type { BountyView, ContractView, MarqueView } from '../../app/views/jobs';
  import { RESOURCES } from '../../domain/economy/resources';
  import { cargoOf, type Ship } from '../../domain/ship/ship';

  /** Contracts, bounties and letters of marque under way, and how many jumps are left. */
  let {
    contracts,
    bounties,
    marques,
    ship
  }: {
    contracts: ContractView[];
    bounties: BountyView[];
    marques: MarqueView[];
    ship: Ship;
  } = $props();
</script>

{#if contracts.length > 0 || bounties.length > 0 || marques.length > 0}
  <div class="jobs">
    {#if contracts.length > 0}
      <ul aria-label="Contracts">
        {#each contracts as contract (contract.id)}
          {@const info = RESOURCES[contract.resource]}
          <li
            class:here={contract.here}
            class:ready={cargoOf(ship, contract.resource) >= contract.qty}
          >
            <span class="gas-dot gas-{info.colour}" aria-hidden="true"></span>
            <span class="what">{contract.qty} T{info.tier}</span>
            <span class="where">{contract.here ? 'Here' : contract.toName}</span>
            <span class="left" class:urgent={contract.jumpsLeft <= 1}>{contract.jumpsLeft}j</span>
          </li>
        {/each}
      </ul>
    {/if}
    {#if bounties.length > 0}
      <ul aria-label="Bounties">
        {#each bounties as bounty (bounty.id)}
          <li class="bounty" class:here={bounty.here}>
            <span class="mark" aria-hidden="true"></span>
            <span class="what">{bounty.target}</span>
            <span class="where">{bounty.here ? 'Here' : bounty.systemName}</span>
            <span class="left" class:urgent={bounty.jumpsLeft <= 1}>{bounty.jumpsLeft}j</span>
          </li>
        {/each}
      </ul>
    {/if}
    {#if marques.length > 0}
      <ul aria-label="Letters of marque">
        {#each marques as marque (marque.targetId + marque.issuerId)}
          <li class="marque">
            <span class="flag" style:background={marque.color} aria-hidden="true"></span>
            <span class="what">Marque</span>
            <span class="where">{marque.targetName}</span>
            <span class="left" class:urgent={marque.jumpsLeft <= 1}>{marque.jumpsLeft}j</span>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
{/if}

<style>
  .jobs {
    display: grid;
    gap: var(--space-1);
  }
  ul {
    display: grid;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
    color: var(--muted);
    font-size: 0.75rem;
  }
  .gas-dot {
    width: 6px;
    height: 6px;
    margin: 0;
  }
  .where {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .what {
    color: var(--text);
  }
  .ready .what,
  .here .where {
    color: var(--contract);
  }
  .bounty.here .where {
    color: var(--bad);
  }
  .mark {
    width: 6px;
    height: 6px;
    border: 1px solid var(--bad);
    border-radius: 50%;
  }
  .flag {
    width: 6px;
    height: 6px;
  }
  .left {
    color: var(--faint);
  }
  .left.urgent {
    color: var(--bad);
  }
</style>

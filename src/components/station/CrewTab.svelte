<script lang="ts">
  import { fmt } from '../format';
  import type { GameController } from '../../app/gameController';
  import type { GameSnapshot } from '../../app/snapshot';
  import { ROLE_IDS } from '../../domain/crew/crew';
  import CrewCard from '../CrewCard.svelte';

  /** The cantina: recruits waiting here, and the officers aboard. */
  let { snapshot, controller }: { snapshot: GameSnapshot; controller: GameController } = $props();
</script>

<h3>Recruits</h3>
{#if snapshot.recruits.length === 0}
  <p class="empty">None.</p>
{:else}
  <ul class="cards">
    {#each snapshot.recruits as recruit (recruit.id)}
      <li>
        <CrewCard member={recruit}>
          <button
            class="primary hire"
            disabled={recruit.fee > snapshot.ship.credits || recruit.replaces !== null}
            onclick={() => controller.hire(recruit.id)}
            aria-label="Hire {recruit.name} for {recruit.fee} cr"
          >
            <span>Hire · {fmt(recruit.fee)}</span>
            <small class="wage">{recruit.wage}/j</small>
          </button>
        </CrewCard>
      </li>
    {/each}
  </ul>
{/if}
{#if snapshot.fixer}
  {@const fixer = snapshot.fixer}
  <h3>Fixer</h3>
  <div class="fixer">
    <span>Infamy <strong class="bad">{fixer.infamy.toFixed(1)}</strong></span>
    <button disabled={fixer.fee > snapshot.ship.credits} onclick={() => controller.lieLow()}>
      Lie low · {fmt(fixer.fee)}
    </button>
  </div>
{/if}
<h3>Aboard <small>{snapshot.crew.length}/{ROLE_IDS.length}</small></h3>
{#if snapshot.crew.length === 0}
  <p class="empty">None.</p>
{:else}
  <ul class="cards">
    {#each snapshot.crew as member (member.id)}
      <li>
        <CrewCard {member}>
          <button onclick={() => controller.dismiss(member.id)} aria-label="Dismiss {member.name}">
            Dismiss
          </button>
        </CrewCard>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .cards {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .fixer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-3);
    border: 1px solid var(--line);
    border-radius: var(--radius);
  }
  .hire {
    display: grid;
    justify-items: center;
    padding-block: var(--space-1);
    line-height: 1.15;
  }
  .hire .wage {
    font-size: 0.7rem;
    opacity: 0.7;
  }
</style>

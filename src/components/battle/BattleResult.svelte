<script lang="ts">
  import { fmt } from '../format';
  import {
    battlePayout,
    battlePrize,
    type Battle,
    type BattleOutcome
  } from '../../domain/travel/combat';
  import { RESOURCES } from '../../domain/economy/resources';
  import { moduleName } from '../../domain/ship/modules';
  import ModuleIcon from '../ModuleIcon.svelte';

  /** How a finished battle went: what it paid and what came aboard. */
  let {
    battle,
    outcome,
    onclose
  }: { battle: Battle; outcome: BattleOutcome; onclose: () => void } = $props();

  const RESULT: Record<BattleOutcome, { title: string; tone: string }> = {
    won: { title: 'Victory', tone: 'good' },
    routed: { title: 'They fled', tone: 'good' },
    fled: { title: 'Escaped', tone: 'neutral' },
    lost: { title: 'Shot down', tone: 'bad' }
  };
  /** A raid reads as one: the prize taken, or the attack broken off. */
  const RAID: Partial<Record<BattleOutcome, { title: string; tone: string }>> = {
    won: { title: 'Prize taken', tone: 'good' },
    fled: { title: 'Broke off', tone: 'neutral' }
  };
  const result = $derived(
    (battle.foe.kind === 'merchant' ? RAID[outcome] : undefined) ?? RESULT[outcome]
  );
  const paid = $derived(battlePayout(battle));
  const prize = $derived(battlePrize(battle));
</script>

<div class="result tone-{result.tone}">
  <strong>{result.title}</strong>
  {#if paid > 0}
    <span class="gold" data-cue="credits">
      {`+${fmt(paid)}` +
        (outcome === 'won' && battle.boarded ? ' · boarded' : '') +
        (prize > 0 ? ` · prize +${fmt(prize)}` : '')}
    </span>
  {:else if outcome === 'lost'}
    <span>Towed. Cargo lost.</span>
  {/if}
  {#if battle.loot?.resource}
    {@const gas = RESOURCES[battle.loot.resource]}
    <span class="loot" data-cue="hold-{gas.id}">
      <span class="gas-dot gas-{gas.colour}" aria-hidden="true"></span>
      {battle.loot.qty}
      {gas.name}
    </span>
  {/if}
  {#if battle.loot?.module}
    <span class="loot" data-cue="hold">
      <ModuleIcon type={battle.loot.module.type} grade={battle.loot.module.grade} size={24} />
      {moduleName(battle.loot.module)}
    </span>
  {/if}
  <button class="primary" onclick={onclose}>Continue</button>
</div>

<style>
  .result {
    display: grid;
    justify-items: center;
    gap: var(--space-2);
    padding: var(--space-4) 0 0;
    text-align: center;
  }
  .result strong {
    font-size: 1.1rem;
    font-weight: 600;
  }
  .result.tone-good strong {
    color: var(--good);
  }
  .result.tone-bad strong {
    color: var(--bad);
  }
  .loot {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--muted);
  }
  button {
    width: 100%;
    margin-top: var(--space-3);
  }
</style>

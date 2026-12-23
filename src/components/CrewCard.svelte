<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { CrewView } from '../app/snapshot';

  /** One officer: name, role and level, what they do, their wage and how close the next level is. */
  let { member, children }: { member: CrewView; children?: Snippet } = $props();
</script>

<div class="crew-card">
  <span class="body">
    <span class="name">
      <i style:background="hsl({member.hue} 45% 62%)" aria-hidden="true"></i>
      {member.name}
    </span>
    <small>
      <span aria-label="Level {member.level}">{member.roleName} {member.level}</span>
      · {member.effect} · {member.wage}/j
    </small>
    {#if member.next !== null}
      <span class="xp" aria-hidden="true">
        <span style:width="{(member.xp / member.next) * 100}%"></span>
      </span>
    {/if}
  </span>
  {#if children}<span class="actions">{@render children()}</span>{/if}
</div>

<style>
  .crew-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-3) 0;
    border-bottom: 1px solid var(--line);
  }
  .body {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .name i {
    display: inline-block;
    width: 6px;
    height: 6px;
    margin-right: var(--space-2);
    border-radius: 50%;
    vertical-align: 0.1em;
  }
  small {
    font-size: 0.75rem;
  }
  .xp {
    height: 1px;
    margin-top: var(--space-1);
    background: var(--line-strong);
  }
  .xp > span {
    display: block;
    height: 100%;
    background: var(--muted);
  }
  .actions {
    display: grid;
    flex: none;
    justify-items: end;
  }
  .actions :global(button) {
    min-height: 2.25rem;
    padding: 0 var(--space-3);
  }
</style>

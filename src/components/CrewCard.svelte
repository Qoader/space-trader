<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { CrewView } from '../app/snapshot';
  import { MAX_LEVEL } from '../domain/crew/crew';

  /** One officer: avatar, role, level pips, what they do and how close the next level is. */
  let { member, children }: { member: CrewView; children?: Snippet } = $props();
  const initials = $derived(
    member.name
      .split(' ')
      .map((w) => w[0])
      .join('')
  );
</script>

<div class="crew-card role-{member.role}" style:--hue={member.hue}>
  <span class="avatar" aria-hidden="true">
    <span class="initials">{initials}</span>
    <span class="role-badge">{member.icon}</span>
  </span>
  <span class="crew-body">
    <strong>{member.name}</strong>
    <span class="crew-role">
      {member.roleName}
      <span class="pips" aria-label="Level {member.level}">
        {#each Array.from({ length: MAX_LEVEL }, (_, i) => i) as i (i)}
          <i class:on={i < member.level}></i>
        {/each}
      </span>
    </span>
    <small class="crew-effect">{member.effect} · {member.wage} cr/jump</small>
    {#if member.next !== null}
      <span class="crew-xp" title="{member.xp}/{member.next} xp · {member.learns}">
        <span style:--fill={member.xp / member.next}></span>
      </span>
    {/if}
  </span>
  {#if children}<span class="crew-actions">{@render children()}</span>{/if}
</div>

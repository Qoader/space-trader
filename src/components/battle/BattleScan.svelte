<script lang="ts">
  import type { Foe } from '../../domain/travel/combat';
  import { radarRead } from '../../domain/travel/intel';
  import { moduleName } from '../../domain/ship/modules';
  import ModuleIcon from '../ModuleIcon.svelte';

  /** The foe's modules the radar reads; the ones it does not reach show as sockets. */
  let { foe, intel }: { foe: Foe; intel: number } = $props();

  const slots = $derived(radarRead(foe, intel));
</script>

<ul class="scan" aria-label="Radar scan of the foe">
  {#each slots as s (s.slot)}
    <li title={s.known && s.module ? moduleName(s.module) : 'Unknown'}>
      {#if s.known && s.module}
        <ModuleIcon type={s.module.type} grade={s.module.grade} size={28} still />
      {:else}
        <span class="socket">{s.known ? '' : '?'}</span>
      {/if}
    </li>
  {/each}
</ul>

<style>
  .scan {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-2);
    margin: 0 0 var(--space-3);
    padding: 0;
    list-style: none;
  }
  .socket {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border: 1px dashed var(--line-strong);
    border-radius: 4px;
    color: var(--faint);
    font-size: 0.7rem;
  }
</style>

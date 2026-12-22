<script lang="ts">
  import { untrack } from 'svelte';
  import { cssColor } from '../core/color';
  import type { FxEvent } from '../app/state';

  /**
   * Washes the edges of the screen when the ship crosses a border: in the new faction's colour,
   * red for an independent world's pirate country, grey for no man's land, and a harsh red throb
   * when a faction seizes the captain's stakes. Purely decorative: no words, no popup.
   */
  let { fx }: { fx: FxEvent[] } = $props();

  type Wash = { key: number; color: string; kind: 'cross' | 'lawless' | 'seized' | 'contact' };
  let washes = $state<Wash[]>([]);
  let key = 0;
  let seen = untrack(() => fx.at(-1)?.id ?? 0);

  function washFor(event: FxEvent): Wash | null {
    if (event.kind === 'territory')
      return event.faction
        ? { key: ++key, color: cssColor(event.faction.color), kind: 'cross' }
        : { key: ++key, color: '#9aa6cc', kind: 'lawless' };
    if (event.kind === 'seized') return { key: ++key, color: '#ff5a6a', kind: 'seized' };
    if (event.kind === 'contact')
      return { key: ++key, color: cssColor(event.faction.color), kind: 'contact' };
    return null;
  }

  $effect(() => {
    const fresh = fx.filter((e) => e.id > seen);
    seen = Math.max(seen, fx.at(-1)?.id ?? 0);
    const added = fresh.map(washFor).filter((w): w is Wash => w !== null);
    if (added.length === 0) return;
    untrack(() => {
      washes = [...washes, ...added];
      const keys = new Set(added.map((w) => w.key));
      setTimeout(() => (washes = washes.filter((w) => !keys.has(w.key))), 2200);
    });
  });
</script>

{#each washes as wash (wash.key)}
  <div class="border-wash wash-{wash.kind}" style:--wash={wash.color} aria-hidden="true">
    <span class="wash-sweep"></span>
    {#if wash.kind === 'contact'}
      <span class="wash-ring"></span>
      <span class="wash-ring wash-ring-late"></span>
    {/if}
  </div>
{/each}

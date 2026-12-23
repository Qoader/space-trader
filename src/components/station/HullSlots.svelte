<script lang="ts">
  import type { HullFrame } from '../../domain/ship/hulls';

  /** A hull frame's weapon, shield and utility slots, as coloured pips. */
  let { frame, align = 'center' }: { frame: HullFrame; align?: 'start' | 'center' } = $props();

  const range = (n: number) => Array.from({ length: n }, (_, i) => i);
</script>

<span
  class="hull-slots align-{align}"
  aria-label="{frame.weapon} weapon, {frame.shield} shield, {frame.utility} utility slots"
>
  {#each range(frame.weapon) as i (i)}<i class="w" title="Weapon slot"></i>{/each}
  {#each range(frame.shield) as i (i)}<i class="s" title="Shield slot"></i>{/each}
  {#each range(frame.utility) as i (i)}<i class="u" title="Utility slot"></i>{/each}
</span>

<style>
  .hull-slots {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    justify-content: center;
    min-height: 6px;
  }
  .align-start {
    justify-content: flex-start;
    padding-top: 0.35em;
  }
  i {
    width: 6px;
    height: 6px;
    border-radius: 2px;
  }
  .w {
    background: #ff7a5a;
  }
  .s {
    background: #5ad1ff;
  }
  .u {
    background: #ffd34d;
  }
</style>

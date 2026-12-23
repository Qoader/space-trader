<script lang="ts">
  import { MAX_CHARGE, SUBSYSTEMS, type Side } from '../../domain/travel/combat';

  /** One side's hull, shield, charge and status, as the bars roll toward them. */
  let {
    who,
    side,
    hull,
    maxHull,
    shield,
    note = null
  }: {
    who: 'you' | 'foe';
    side: Side;
    /** Hull and shield as the bars show them now (they roll toward the battle's values). */
    hull: number;
    maxHull: number;
    shield: number;
    /** A plain line after the status, such as the foe's chance to hit. */
    note?: string | null;
  } = $props();

  const foe = $derived(who === 'foe');
  const status = $derived([
    ...(side.jammed ? ['Jammed'] : []),
    ...SUBSYSTEMS.filter((s) => side.disabled[s]).map((s) => `${s} off ${side.disabled[s]}`)
  ]);
</script>

<div class="side" class:foe-side={foe}>
  <span class="who">{foe ? 'Foe' : 'You'}</span>
  <span class="bar hull" title="Hull">
    <i style:--f={hull / maxHull}></i>
    <b data-testid={foe ? 'foe-hull' : undefined}>{Math.round(hull)}</b>
  </span>
  <span class="bar shield" title="Shield">
    <i style:--f={side.maxShield ? shield / side.maxShield : 0}></i>
    <b>{Math.round(shield)}</b>
  </span>
  <span class="charge" aria-label="{foe ? 'Foe charge' : 'Charge'} {side.charge} of {MAX_CHARGE}">
    {#each Array.from({ length: MAX_CHARGE }, (_, i) => i) as i (i)}
      <i class:lit={i < side.charge}></i>
    {/each}
  </span>
  <span class="status">
    {#each status as st (st)}<em>{st}</em>{/each}
    {#if note}<em class="plain">{note}</em>{/if}
  </span>
</div>

<style>
  .side {
    display: grid;
    gap: var(--space-2);
    align-content: start;
  }
  .foe-side {
    text-align: right;
  }
  .who {
    color: var(--faint);
    font-size: 0.62rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }
  .bar {
    position: relative;
    display: block;
    height: 1.1rem;
  }
  .bar::before,
  .bar i {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 2px;
  }
  .bar::before {
    background: var(--line);
  }
  .bar i {
    background: var(--text);
    transform: scaleX(var(--f));
    transform-origin: left;
  }
  .foe-side .bar i {
    transform-origin: right;
  }
  .bar.shield i {
    background: var(--accent);
  }
  .bar b {
    position: absolute;
    top: -2px;
    left: 0;
    font-size: 0.8rem;
    font-weight: 400;
  }
  .foe-side .bar b {
    left: auto;
    right: 0;
  }
  .bar.shield b {
    color: var(--accent);
  }
  .charge {
    display: flex;
    gap: 3px;
  }
  .foe-side .charge {
    justify-content: flex-end;
  }
  .charge i {
    width: 10px;
    height: 3px;
    background: var(--line-strong);
  }
  .charge i.lit {
    background: var(--gold);
  }
  .status {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    min-height: 1rem;
    font-size: 0.72rem;
  }
  .foe-side .status {
    justify-content: flex-end;
  }
  .status em {
    color: var(--bad);
    font-style: normal;
  }
  .status em.plain {
    color: var(--faint);
  }
</style>

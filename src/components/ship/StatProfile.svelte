<script lang="ts">
  import { DAMAGE_INFO, DAMAGE_TYPES } from '../../domain/ship/modules';
  import type { ShipStats } from '../../domain/ship/ship';
  import StatValue from '../StatValue.svelte';

  /** The ship's combat and travel figures; each flashes as a refit changes it. */
  let { stats }: { stats: ShipStats } = $props();

  const pct = (p: number) => `${Math.round(p * 100)}%`;
  const ly = (n: number) => `${Math.round(n)} ly`;
  /** Attack per damage type, for the mix bar. */
  const mix = $derived(
    DAMAGE_TYPES.map((type) => ({
      type,
      share: stats.weapons.filter((w) => w.spec.type === type).reduce((sum, w) => sum + w.damage, 0)
    })).filter((m) => m.share > 0)
  );
</script>

<dl class="stats">
  <div>
    <dt>Hull</dt>
    <dd><StatValue value={stats.maxHull} /></dd>
  </div>
  <div>
    <dt>Attack</dt>
    <dd>
      <StatValue value={stats.attack} />
      <span class="mix" aria-hidden="true">
        {#each mix as m (m.type)}
          <i style:background={DAMAGE_INFO[m.type].color} style:flex={m.share}></i>
        {/each}
      </span>
    </dd>
  </div>
  <div>
    <dt>Shield</dt>
    <dd><StatValue value={stats.shield} /></dd>
  </div>
  <div>
    <dt>Armour</dt>
    <dd><StatValue value={stats.armour} format={pct} /></dd>
  </div>
  <div>
    <dt>Dodge</dt>
    <dd><StatValue value={stats.dodge} format={pct} /></dd>
  </div>
  <div>
    <dt>Aim</dt>
    <dd>+<StatValue value={stats.aim} format={pct} /></dd>
  </div>
  <div>
    <dt>Escape</dt>
    <dd>+<StatValue value={stats.escape} format={pct} /></dd>
  </div>
  <div>
    <dt>Jump</dt>
    <dd><StatValue value={stats.jumpRange} format={ly} /></dd>
  </div>
  <div>
    <dt>Sensors</dt>
    <dd><StatValue value={stats.sensorRange} format={ly} /></dd>
  </div>
  {#if stats.intercept > 0}
    <div>
      <dt>Intercept</dt>
      <dd><StatValue value={stats.intercept} format={pct} /></dd>
    </div>
  {/if}
  {#if stats.ecm > 0}
    <div>
      <dt>ECM</dt>
      <dd>−<StatValue value={stats.ecm} format={pct} /></dd>
    </div>
  {/if}
  {#if stats.repair > 0}
    <div>
      <dt>Repair</dt>
      <dd><StatValue value={stats.repair} />/rd</dd>
    </div>
  {/if}
</dl>

<style>
  .stats {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: var(--space-4) var(--space-3);
    margin: 0;
  }
  dt {
    color: var(--faint);
    font-size: 0.62rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }
  dd {
    margin: 0;
  }
  .mix {
    display: flex;
    gap: 1px;
    width: 3rem;
    height: 2px;
    margin-top: var(--space-1);
  }
</style>

<script lang="ts">
  import { fmt } from '../format';
  import type { GameController } from '../../app/gameController';
  import type { Ship } from '../../domain/ship/ship';
  import {
    HULL_IDS,
    PAINT_IDS,
    PAINTS,
    type HullId,
    type ShipLook
  } from '../../domain/ship/appearance';
  import { HULLS, refitCost } from '../../domain/ship/hulls';
  import { cssColor } from '../../core/color';
  import ShipPreview from '../ShipPreview.svelte';
  import HullSlots from './HullSlots.svelte';

  /** Refits: trying on hulls and paints, then paying for the changes. */
  let {
    ship,
    built,
    controller,
    draft = $bindable()
  }: {
    ship: Ship;
    /** The hulls this shipyard builds. */
    built: HullId[];
    controller: GameController;
    /** The look being tried on; null shows the ship as it is. Kept while other tabs are open. */
    draft: ShipLook | null;
  } = $props();

  const look = $derived(draft ?? ship.look);
  const cost = $derived(refitCost(ship.look, look));
  const frame = $derived(HULLS[look.hull]);
  /** The fitted hull and those this shipyard builds. */
  const hulls = $derived(HULL_IDS.filter((id) => id === ship.look.hull || built.includes(id)));
  const SLOTS = [
    { key: 'paint', label: 'Hull paint' },
    { key: 'accent', label: 'Accent' }
  ] as const;
</script>

<div class="preview">
  <ShipPreview {look} size={112} thrust label="Preview: {frame.name} hull" />
  <dl class="figures">
    <div>
      <dt>Hull</dt>
      <dd>{frame.hull}</dd>
    </div>
    <div>
      <dt>Dodge</dt>
      <dd>{Math.round(frame.dodge * 100)}%</dd>
    </div>
    <div>
      <dt>Cargo</dt>
      <dd>+{frame.cargo}</dd>
    </div>
    <div>
      <dt>Slots</dt>
      <dd><HullSlots {frame} align="start" /></dd>
    </div>
  </dl>
</div>
<h3>Hull</h3>
<div class="hulls">
  {#each hulls as id (id)}
    {@const option = HULLS[id]}
    <button
      class="hull"
      aria-pressed={look.hull === id}
      aria-label="{option.name} hull"
      onclick={() => (draft = { ...look, hull: id })}
    >
      <ShipPreview look={{ ...look, hull: id }} size={40} />
      <span>{option.name}</span>
      <HullSlots frame={option} />
      <small>{id === ship.look.hull ? 'Fitted' : fmt(option.price)}</small>
    </button>
  {/each}
</div>
{#each SLOTS as slot (slot.key)}
  <h3>{slot.label}</h3>
  <div class="swatches">
    {#each PAINT_IDS as id (id)}
      <button
        class="swatch"
        style:--swatch={cssColor(PAINTS[id].color)}
        aria-pressed={look[slot.key] === id}
        aria-label="{slot.label} {PAINTS[id].name}"
        title={PAINTS[id].name}
        onclick={() => (draft = { ...look, [slot.key]: id })}
      ></button>
    {/each}
  </div>
{/each}
<div class="footer-actions">
  <button disabled={cost === 0} onclick={() => (draft = null)}>Reset</button>
  <button
    class="primary"
    disabled={cost === 0 || cost > ship.credits}
    onclick={() => controller.refit(look)}
  >
    {cost === 0 ? 'No changes' : `Apply refit (${cost} cr)`}
  </button>
</div>

<style>
  .preview {
    display: flex;
    align-items: center;
    gap: var(--space-5);
  }
  .preview .figures {
    flex: 1;
    grid-template-columns: repeat(2, 1fr);
    margin: 0;
  }
  .hulls {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr));
    gap: var(--space-2);
  }
  .hull {
    display: grid;
    justify-items: center;
    gap: var(--space-1);
    padding: var(--space-3) var(--space-2);
    border-color: var(--line);
  }
  .hull[aria-pressed='true'] {
    border-color: var(--text);
  }
  .hull small {
    font-size: 0.72rem;
  }
  .swatches {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(1.75rem, 2.25rem));
    gap: var(--space-2);
  }
  .swatch {
    width: 100%;
    min-height: 0;
    aspect-ratio: 1;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 50%;
    background: var(--swatch);
  }
  .swatch:not(:disabled):hover {
    border-color: var(--text);
    background: var(--swatch);
  }
  .swatch[aria-pressed='true'] {
    outline: 1px solid var(--text);
    outline-offset: 3px;
  }
  .footer-actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
    margin-top: var(--space-6);
  }
</style>

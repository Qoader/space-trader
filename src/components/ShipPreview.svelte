<script lang="ts">
  import { cssColor } from '../core/color';
  import type { ShipLook } from '../domain/ship/appearance';
  import { HULL_SHAPES, lookColors, partPolygons } from '../render/draw/shipShapes';

  /** The ship of `look` drawn as SVG, nose up; `thrust` lights its drives. */
  let {
    look,
    size = 120,
    thrust = false,
    label
  }: { look: ShipLook; size?: number; thrust?: boolean; label?: string } = $props();

  const shape = $derived(HULL_SHAPES[look.hull]);
  const colors = $derived(lookColors(look));
  const pointsOf = (points: number[]) =>
    points.reduce((s, v, i) => s + (i % 2 ? `,${v} ` : `${v}`), '');
</script>

<svg
  class="ship-preview"
  width={size}
  height={size}
  viewBox="-1.25 -1.25 2.5 2.5"
  role="img"
  aria-label={label}
  aria-hidden={label ? undefined : 'true'}
>
  <g transform="rotate(-90)" stroke-linejoin="round">
    {#if thrust}
      {#each shape.engines as e, i (i)}
        <polygon
          class="exhaust"
          points="{e.x},{e.y - e.r} {e.x - 0.55},{e.y} {e.x},{e.y + e.r}"
          fill="#58c4ff"
          opacity="0.7"
        />
        <polygon
          points="{e.x},{e.y - e.r / 2} {e.x - 0.3},{e.y} {e.x},{e.y + e.r / 2}"
          fill="#fff"
          opacity="0.8"
        />
      {/each}
    {/if}
    {#each shape.engines as e, i (i)}
      <circle cx={e.x} cy={e.y} r={e.r} fill={cssColor(colors.dark)} />
    {/each}
    {#each shape.parts as part, i (i)}
      {@const stroke = part.fill === 'glass' ? 'none' : cssColor(colors.outline)}
      {#if part.kind === 'ellipse'}
        <ellipse
          cx={part.x}
          cy={part.y}
          rx={part.rx}
          ry={part.ry}
          fill={cssColor(colors[part.fill])}
          {stroke}
          stroke-width="0.03"
        />
      {:else}
        {#each partPolygons(part) as points, j (j)}
          <polygon
            points={pointsOf(points)}
            fill={cssColor(colors[part.fill])}
            {stroke}
            stroke-width="0.03"
          />
        {/each}
      {/if}
    {/each}
  </g>
</svg>

<style>
  .ship-preview {
    display: block;
    overflow: visible;
  }
  .exhaust {
    animation: flicker 0.12s infinite alternate;
    transform-box: fill-box;
    transform-origin: right center;
  }
  @keyframes flicker {
    to {
      transform: scaleX(0.8);
    }
  }
</style>

<script lang="ts" module>
  /** The colour of each module grade, stock grey to legendary gold. */
  export const GRADE_COLORS = ['#8a93a8', '#5fd38d', '#58a6ff', '#b07cff', '#ff9f43', '#ffd34d'];
  export const GRADE_NAMES = ['Stock', 'Common', 'Fine', 'Superior', 'Masterwork', 'Legendary'];
</script>

<script lang="ts">
  import type { ModuleType } from '../domain/ship/modules';

  /** A module's illustration: line art of the type, tinted by grade, with a small idle motion. */
  let {
    type,
    grade,
    size = 48,
    still = false,
    label
  }: {
    type: ModuleType;
    grade: number;
    size?: number;
    /** No idle animation (long lists). */
    still?: boolean;
    label?: string;
  } = $props();

  const color = $derived(GRADE_COLORS[grade] ?? GRADE_COLORS[0]);
  const uid = $props.id();
</script>

<svg
  class="module-icon"
  class:still
  width={size}
  height={size}
  viewBox="0 0 48 48"
  role="img"
  aria-label={label}
  aria-hidden={label ? undefined : 'true'}
  style:--grade={color}
  style:color
>
  <defs>
    <radialGradient id="{uid}-bg" cx="50%" cy="35%" r="70%">
      <stop offset="0" stop-color={color} stop-opacity="0.32" />
      <stop offset="1" stop-color="#0b1022" stop-opacity="0.9" />
    </radialGradient>
    <linearGradient id="{uid}-metal" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#5d6a8c" />
      <stop offset="1" stop-color="#262e48" />
    </linearGradient>
  </defs>
  <rect
    x="1.5"
    y="1.5"
    width="45"
    height="45"
    rx="10"
    fill="url(#{uid}-bg)"
    stroke={color}
    stroke-opacity="0.55"
  />
  <g
    fill="url(#{uid}-metal)"
    stroke="#cfd8ee"
    stroke-width="1.2"
    stroke-linejoin="round"
    stroke-linecap="round"
  >
    {#if type === 'drive'}
      <path d="M14 14h14l6 10-6 10H14z" />
      <path d="M18 18h8M18 30h8" fill="none" />
      <path class="flame" d="M34 24l9-5-3 5 3 5z" fill={color} stroke="none" />
      <circle cx="11" cy="24" r="3" fill={color} stroke="none" opacity="0.6" />
    {:else if type === 'plating'}
      <path d="M24 7l14 6v10c0 9-6 15-14 18-8-3-14-9-14-18V13z" />
      <path
        d="M24 13l8 3.5v6c0 5-3.5 8.5-8 10.5-4.5-2-8-5.5-8-10.5v-6z"
        fill="none"
        stroke={color}
      />
      <path d="M24 7v34M10 18h28" fill="none" opacity="0.35" />
    {:else if type === 'hold'}
      <path d="M10 17l14-7 14 7v15l-14 7-14-7z" />
      <path d="M10 17l14 7 14-7M24 24v15" fill="none" />
      <path d="M17 13.5l14 7" fill="none" stroke={color} stroke-width="2" />
    {:else if type === 'tank'}
      <rect x="15" y="8" width="18" height="32" rx="9" />
      <rect class="gas" x="18" y="22" width="12" height="15" rx="6" fill={color} stroke="none" />
      <path d="M20 12h8" fill="none" />
    {:else if type === 'scanner'}
      <path d="M12 34a16 16 0 0 1 16-22" fill="none" stroke-width="2" />
      <path d="M12 38h16l-8-8z" />
      <circle cx="22" cy="26" r="2.6" fill={color} stroke="none" />
      <g class="sweep">
        <path d="M22 26l14-12a18 18 0 0 1 3 9z" fill={color} stroke="none" opacity="0.45" />
      </g>
      <circle class="blip" cx="34" cy="18" r="1.6" fill="#fff" stroke="none" />
    {:else if type === 'laser'}
      <rect x="8" y="19" width="20" height="10" rx="3" />
      <rect x="28" y="21.5" width="6" height="5" rx="1" />
      <path d="M12 19v-4h8v4" fill="none" />
      <path class="beam" d="M35 24h10" stroke={color} stroke-width="3" />
    {:else if type === 'railgun'}
      <path d="M6 19h30M6 29h30" fill="none" stroke-width="3" stroke={color} />
      <rect x="6" y="17" width="10" height="14" rx="2" />
      <path class="slug" d="M24 22h7l3 2-3 2h-7z" fill="#fff" stroke="none" />
    {:else if type === 'missiles'}
      <g class="rack">
        <path d="M8 16h22l6 3-6 3H8z" />
        <path d="M8 26h22l6 3-6 3H8z" />
      </g>
      <path d="M8 16l-3-3M8 22l-3 3M8 26l-3-3M8 32l-3 3" fill="none" />
      <path d="M22 16v6M22 26v6" fill="none" stroke={color} stroke-width="2" />
    {:else if type === 'ion'}
      <path d="M10 14c6 0 6 20 12 20s6-20 12-20" fill="none" stroke-width="2" />
      <rect x="8" y="34" width="32" height="6" rx="2" />
      <path class="bolt" d="M26 6l-6 10h5l-4 9 9-12h-5l4-7z" fill={color} stroke="none" />
    {:else if type === 'plasma'}
      <path d="M6 22l20-4v12l-20-4z" />
      <circle class="orb" cx="33" cy="24" r="7" fill={color} stroke="#fff" />
      <circle cx="31" cy="22" r="2" fill="#fff" stroke="none" />
    {:else if type === 'prism'}
      <path class="facets" d="M24 6l15 9v18l-15 9-15-9V15z" fill={color} fill-opacity="0.18" />
      <path d="M24 6v36M9 15l30 18M39 15L9 33" fill="none" stroke={color} opacity="0.7" />
      <path d="M24 14l8 5v10l-8 5-8-5V19z" />
    {:else if type === 'deflector'}
      <path class="dome" d="M8 32a16 16 0 0 1 32 0" fill="none" stroke={color} stroke-width="3" />
      <path d="M8 32a16 16 0 0 1 32 0" fill="none" stroke="#fff" opacity="0.4" />
      <rect x="18" y="30" width="12" height="8" rx="2" />
      <path d="M14 10l6 8-8-2M36 10l-6 8 8-2" fill="none" />
    {:else if type === 'phase'}
      <circle
        class="ring-a"
        cx="24"
        cy="24"
        r="16"
        fill="none"
        stroke={color}
        stroke-dasharray="6 4"
      />
      <circle
        class="ring-b"
        cx="24"
        cy="24"
        r="11"
        fill="none"
        stroke="#fff"
        stroke-dasharray="3 5"
      />
      <circle cx="24" cy="24" r="5" fill={color} stroke="none" />
    {:else if type === 'pointDefense'}
      <circle cx="24" cy="30" r="8" />
      <path class="turret" d="M24 30l10-14" stroke-width="3" />
      <circle cx="36" cy="12" r="5" fill="none" stroke={color} />
      <path d="M36 5v3M36 16v3M29 12h3M40 12h3" fill="none" stroke={color} />
      <rect x="14" y="36" width="20" height="5" rx="2" />
    {:else if type === 'ecm'}
      <path d="M24 40V18" stroke-width="2" fill="none" />
      <path d="M18 40h12l-6-6z" />
      <circle cx="24" cy="16" r="3" fill={color} stroke="none" />
      <g class="waves" fill="none" stroke={color}>
        <path d="M17 10a10 10 0 0 0 0 12M31 10a10 10 0 0 1 0 12" />
        <path d="M12 6a16 16 0 0 0 0 20M36 6a16 16 0 0 1 0 20" opacity="0.6" />
      </g>
    {:else if type === 'drones'}
      <g class="hover">
        <rect x="17" y="19" width="14" height="10" rx="3" />
        <path d="M17 21l-6-5M31 21l6-5M17 27l-6 5M31 27l6-5" fill="none" />
        <circle cx="10" cy="15" r="3.5" fill="none" stroke={color} />
        <circle cx="38" cy="15" r="3.5" fill="none" stroke={color} />
        <circle cx="10" cy="33" r="3.5" fill="none" stroke={color} />
        <circle cx="38" cy="33" r="3.5" fill="none" stroke={color} />
        <circle cx="24" cy="24" r="2" fill={color} stroke="none" />
      </g>
    {:else if type === 'targeting'}
      <circle cx="24" cy="24" r="14" fill="none" />
      <circle class="lock" cx="24" cy="24" r="7" fill="none" stroke={color} stroke-width="2" />
      <path d="M24 6v8M24 34v8M6 24h8M34 24h8" fill="none" />
      <circle cx="24" cy="24" r="1.8" fill="#fff" stroke="none" />
    {:else if type === 'capacitor'}
      <rect x="10" y="12" width="12" height="26" rx="3" />
      <rect x="26" y="12" width="12" height="26" rx="3" />
      <rect
        class="cell"
        x="12.5"
        y="24"
        width="7"
        height="11.5"
        rx="1.5"
        fill={color}
        stroke="none"
      />
      <rect
        class="cell late"
        x="28.5"
        y="20"
        width="7"
        height="15.5"
        rx="1.5"
        fill={color}
        stroke="none"
      />
      <path d="M14 9h4M30 9h4" fill="none" stroke-width="2" />
    {:else if type === 'afterburner'}
      <path d="M8 16l10 8-10 8M18 16l10 8-10 8" fill="none" stroke={color} stroke-width="3" />
      <path class="flame" d="M30 24l13-7-4 7 4 7z" fill={color} stroke="none" />
    {:else if type === 'cargoPod'}
      <rect x="10" y="13" width="28" height="22" rx="7" />
      <path d="M18 13v22M30 13v22" fill="none" stroke={color} stroke-width="2" />
      <path d="M38 24h5" fill="none" />
    {/if}
  </g>
  {#if grade > 0}
    <g class="pips">
      {#each Array.from({ length: grade }, (_, i) => i) as i (i)}
        <circle cx={24 - (grade - 1) * 2.6 + i * 5.2} cy="44" r="1.6" fill={color} />
      {/each}
    </g>
  {/if}
</svg>

<style>
  .module-icon {
    display: block;
    flex: none;
    overflow: visible;
    filter: drop-shadow(0 0 4px color-mix(in srgb, var(--grade) 35%, transparent));
  }
  .module-icon :global(*) {
    transform-box: fill-box;
    transform-origin: center;
  }
  .flame {
    animation: flicker 0.18s steps(2) infinite alternate;
  }
  .sweep {
    transform-origin: 22px 26px !important;
    transform-box: view-box !important;
    animation: spin 2.6s linear infinite;
  }
  .blip {
    animation: blink 2.6s ease-in-out infinite;
  }
  .beam {
    animation: blink 1.4s ease-in-out infinite;
  }
  .slug {
    animation: slide 1.6s cubic-bezier(0.5, 0, 0.9, 0.4) infinite;
  }
  .bolt,
  .orb,
  .lock,
  .facets {
    animation: pulse 1.8s ease-in-out infinite;
  }
  .ring-a {
    animation: spin 6s linear infinite;
  }
  .ring-b {
    animation: spin 4s linear infinite reverse;
  }
  .turret {
    transform-origin: 0 100% !important;
    animation: sway 3s ease-in-out infinite;
  }
  .waves {
    animation: blink 1.2s ease-in-out infinite;
  }
  .hover {
    animation: bob 2.2s ease-in-out infinite;
  }
  .cell {
    transform-origin: 50% 100% !important;
    animation: charge 2s ease-in-out infinite;
  }
  .cell.late {
    animation-delay: 0.5s;
  }
  .gas {
    transform-origin: 50% 100% !important;
    animation: charge 3s ease-in-out infinite;
  }
  .dome {
    animation: pulse 2.4s ease-in-out infinite;
  }
  .still :global(*) {
    animation: none !important;
  }
  @keyframes flicker {
    to {
      transform: scaleX(0.7);
      opacity: 0.75;
    }
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  @keyframes blink {
    50% {
      opacity: 0.25;
    }
  }
  @keyframes pulse {
    50% {
      transform: scale(1.08);
      opacity: 0.75;
    }
  }
  @keyframes slide {
    from {
      transform: translateX(-12px);
      opacity: 0;
    }
    30% {
      opacity: 1;
    }
    to {
      transform: translateX(10px);
      opacity: 0;
    }
  }
  @keyframes sway {
    50% {
      transform: rotate(-14deg);
    }
  }
  @keyframes bob {
    50% {
      transform: translateY(-2px);
    }
  }
  @keyframes charge {
    0%,
    100% {
      transform: scaleY(0.55);
    }
    50% {
      transform: scaleY(1);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .module-icon :global(*) {
      animation: none !important;
    }
  }
</style>

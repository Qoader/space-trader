<script lang="ts">
  import { untrack } from 'svelte';
  import type { FxEvent } from '../app/state';

  /**
   * Throws a shower of coins into the credits gauge for every payout the controller queues, more
   * for bigger sums. Purely decorative.
   */
  let { fx }: { fx: FxEvent[] } = $props();

  /** A coin flying from where the money was made to the credits gauge. */
  type Coin = { key: number; x: number; y: number; dx: number; dy: number; delay: number };
  let coins = $state<Coin[]>([]);
  let coinKey = 0;

  /** Credits each event brings in, for the coin shower: none for most events. */
  function payout(event: FxEvent): number {
    switch (event.kind) {
      case 'sale':
        return Math.max(0, event.profit);
      case 'contract':
        return event.contract.reward;
      case 'goal':
        return event.goal.reward;
      case 'anomaly':
        return event.anomaly.credits;
      case 'bounty':
        return event.change === 'claimed' ? event.bounty.reward : 0;
      case 'battle':
        return event.credits;
      case 'dividend':
        return event.amount;
      case 'contact':
        return event.credits;
      case 'cache':
        return event.cache.kind === 'credits' ? event.got : 0;
      default:
        return 0;
    }
  }

  /** Throws coins from the middle of the screen to the credits gauge: more for bigger payouts. */
  function shower(amount: number, delay: number) {
    const gauge = document.querySelector('[data-testid="credits"]')?.parentElement;
    if (!gauge) return;
    const to = gauge.getBoundingClientRect();
    const tx = to.left + to.width * 0.35;
    const ty = to.top + to.height / 2;
    const n = Math.min(14, 3 + Math.floor(Math.log2(1 + amount / 20)));
    const fresh: Coin[] = Array.from({ length: n }, (_, i) => {
      const x = window.innerWidth / 2 + (Math.random() - 0.5) * 120;
      const y = window.innerHeight * 0.55 + (Math.random() - 0.5) * 80;
      return { key: ++coinKey, x, y, dx: tx - x, dy: ty - y, delay: delay + i * 45 };
    });
    coins = [...coins, ...fresh];
    const keys = new Set(fresh.map((c) => c.key));
    later(delay + n * 45 + 900, () => (coins = coins.filter((c) => !keys.has(c.key))));
  }
  // Events already in the state when the page loads were paid out before.
  let seen = untrack(() => fx.at(-1)?.id ?? 0);

  const later = (ms: number, fn: () => void) => setTimeout(fn, ms);
  let layer: HTMLDivElement;

  /**
   * The layer is a popover so it can sit in the top layer, above the modal station dialog;
   * showing it again lifts it above anything opened since.
   */
  function raise() {
    if (!layer?.showPopover) return;
    if (layer.matches(':popover-open')) layer.hidePopover();
    layer.showPopover();
  }

  $effect(() => {
    const fresh = fx.filter((e) => e.id > seen);
    seen = Math.max(seen, fx.at(-1)?.id ?? 0);
    const paid = fresh.map(payout).filter((amount) => amount > 0);
    if (paid.length === 0) return;
    raise();
    untrack(() => paid.forEach((amount, i) => shower(amount, i * 300)));
  });
</script>

<div class="fx-layer" popover="manual" aria-hidden="true" bind:this={layer}>
  {#each coins as coin (coin.key)}
    <span
      class="fx-coin"
      style:left="{coin.x}px"
      style:top="{coin.y}px"
      style:--dx="{coin.dx}px"
      style:--dy="{coin.dy}px"
      style:--delay="{coin.delay}ms"
    ></span>
  {/each}
</div>

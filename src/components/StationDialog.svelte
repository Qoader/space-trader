<script lang="ts">
  import type { GameController } from '../app/gameController';
  import type { GameSnapshot } from '../app/snapshot';
  import { RESOURCES } from '../domain/economy/resources';
  import { cargoOf, holdUsed } from '../domain/ship/ship';
  import { HULL_IDS, PAINT_IDS, PAINTS, type ShipLook } from '../domain/ship/appearance';
  import { HULLS, refitCost } from '../domain/ship/hulls';
  import ModuleIcon from './ModuleIcon.svelte';
  import { cssColor } from '../core/color';
  import ShipPreview from './ShipPreview.svelte';
  import CrewCard from './CrewCard.svelte';
  import { REPAIR_PRICE_PER_POINT } from '../domain/ship/shipyard';
  import { moduleName as moduleNameOf } from '../domain/ship/modules';

  let {
    snapshot,
    controller,
    onOpenShip
  }: { snapshot: GameSnapshot; controller: GameController; onOpenShip: () => void } = $props();
  let tab = $state<
    'market' | 'contracts' | 'crew' | 'invest' | 'embassy' | 'shipyard' | 'appearance'
  >('market');
  const deliverable = $derived(snapshot.contracts.filter((c) => c.deliverable));
  /** Contracts for this system whose gas is not all aboard yet. */
  const shortHere = $derived(snapshot.contracts.filter((c) => c.here && !c.deliverable));
  const full = $derived(snapshot.contracts.length >= snapshot.career.contractSlots);
  /** The look being tried on in the Appearance tab; null shows the ship as it is. */
  let draft = $state<ShipLook | null>(null);
  /** Units per trade; 'max' buys all that stock, credits and hold allow, and sells all held. */
  let qty = $state<number | 'max'>(1);
  const QUANTITIES = [1, 5, 10, 'max'] as const;
  const freeSpace = $derived(snapshot.stats.cargoCapacity - holdUsed(snapshot.ship));
  const buyQty = (stock: number, price: number | null) =>
    qty !== 'max'
      ? qty
      : price === null
        ? 0
        : Math.max(0, Math.min(stock, freeSpace, Math.floor(snapshot.ship.credits / price)));
  const sellQty = (held: number) => (qty === 'max' ? held : qty);
  let dialog: HTMLDialogElement;

  const planet = $derived(snapshot.orbiting!);
  const market = $derived(snapshot.market!);
  /** Who runs the station, and its tech level. */
  const subtitle = $derived(
    market.kind === 'settlement'
      ? `${market.civilization.name} · T${market.civilization.techLevel}`
      : `${market.refinery.owner ? `${market.refinery.owner} refinery` : 'Refinery'} · T${market.refinery.techLevel}`
  );
  /** A refinery only sells. */
  const buysGas = $derived(market.kind === 'settlement');
  const shipyard = $derived(snapshot.services?.shipyard ?? null);
  const look = $derived(draft ?? snapshot.ship.look);
  const cost = $derived(refitCost(snapshot.ship.look, look));
  /** The fitted hull and those this shipyard builds. */
  const hulls = $derived(
    HULL_IDS.filter((id) => id === snapshot.ship.look.hull || shipyard?.hulls.includes(id))
  );
  const SLOTS = [
    { key: 'paint', label: 'Hull paint' },
    { key: 'accent', label: 'Accent' }
  ] as const;
  const fmt = (n: number) => n.toLocaleString('en-US');
  const range = (n: number) => Array.from({ length: n }, (_, i) => i);

  $effect(() => {
    if (!dialog.open) dialog.showModal();
  });
</script>

<dialog
  bind:this={dialog}
  class="station"
  aria-labelledby="station-title"
  oncancel={(e) => {
    e.preventDefault();
    controller.undock();
  }}
>
  <header>
    <div>
      <h2 id="station-title">{planet.name}</h2>
      <p>
        {subtitle +
          (snapshot.space.kind === 'independent' && snapshot.market?.kind === 'settlement'
            ? ' · Black market'
            : '')}
      </p>
    </div>
    <div class="head-right">
      <span class="wallet" data-testid="station-credits">{fmt(snapshot.ship.credits)}</span>
      <button onclick={() => controller.undock()}>Undock</button>
    </div>
  </header>

  <div class="tabs" role="tablist">
    <button role="tab" aria-selected={tab === 'market'} onclick={() => (tab = 'market')}>
      Market
    </button>
    {#if buysGas}
      <button role="tab" aria-selected={tab === 'contracts'} onclick={() => (tab = 'contracts')}>
        Contracts
        {#if snapshot.offers.length + snapshot.bountyOffers.length > 0}
          <span class="count">{snapshot.offers.length + snapshot.bountyOffers.length}</span>
        {/if}
      </button>
      <button role="tab" aria-selected={tab === 'crew'} onclick={() => (tab = 'crew')}>
        Crew
        {#if snapshot.recruits.length > 0}
          <span class="count">{snapshot.recruits.length}</span>
        {/if}
      </button>
    {/if}
    {#if snapshot.embassy}
      <button role="tab" aria-selected={tab === 'embassy'} onclick={() => (tab = 'embassy')}>
        Embassy
      </button>
    {/if}
    {#if snapshot.stake}
      <button role="tab" aria-selected={tab === 'invest'} onclick={() => (tab = 'invest')}>
        Invest
      </button>
    {/if}
    {#if shipyard}
      <button role="tab" aria-selected={tab === 'shipyard'} onclick={() => (tab = 'shipyard')}>
        Shipyard
      </button>
      <button role="tab" aria-selected={tab === 'appearance'} onclick={() => (tab = 'appearance')}>
        Appearance
      </button>
    {/if}
  </div>

  {#if (shipyard && shipyard.repairCost > 0) || deliverable.length > 0 || (buysGas && shortHere.length > 0)}
    <ul class="notices">
      {#if shipyard && shipyard.repairCost > 0}
        <li>
          <span>
            Hull {Math.round((snapshot.ship.hull / snapshot.stats.maxHull) * 100)}%
          </span>
          <button
            disabled={snapshot.ship.credits < REPAIR_PRICE_PER_POINT}
            onclick={() => controller.repair()}
            aria-label="Repair hull"
          >
            Repair · {fmt(
              Math.min(shipyard.repairCost, snapshot.ship.credits - (snapshot.ship.credits % 4))
            )}
          </button>
        </li>
      {/if}
      {#each deliverable as contract (contract.id)}
        {@const info = RESOURCES[contract.resource]}
        <li>
          <span>
            <span class="gas-dot gas-{info.colour}" aria-hidden="true"></span>
            {contract.qty}
            {info.name} <small>{contract.fromName}</small>
          </span>
          <button class="primary" onclick={() => controller.deliverContract(contract.id)}>
            Deliver · {fmt(contract.reward)}
          </button>
        </li>
      {/each}
      {#if buysGas}
        {#each shortHere as contract (contract.id)}
          {@const info = RESOURCES[contract.resource]}
          <li class="short">
            <span>
              <span class="gas-dot gas-{info.colour}" aria-hidden="true"></span>
              {contract.qty}
              {info.name}
            </span>
            <small>{cargoOf(snapshot.ship, contract.resource)}/{contract.qty} aboard</small>
          </li>
        {/each}
      {/if}
    </ul>
  {/if}

  {#if tab === 'market'}
    <div class="segmented" role="group" aria-label="Trade quantity">
      {#each QUANTITIES as q (q)}
        <button aria-pressed={qty === q} onclick={() => (qty = q)}>
          {q === 'max' ? 'Max' : `×${q}`}
        </button>
      {/each}
    </div>
    {#if snapshot.quotes.length === 0}
      <p class="empty">Nothing for sale.</p>
    {:else}
      <table class="market">
        <thead>
          <tr>
            <th>Gas</th>
            <th>Stock</th>
            <th>Buy</th>
            {#if buysGas}<th>Sell</th>{/if}
            <th>Held</th>
            <th><span class="sr-only">Trade</span></th>
          </tr>
        </thead>
        <tbody>
          {#each snapshot.quotes as quote (quote.resource)}
            {@const info = RESOURCES[quote.resource]}
            {@const held = cargoOf(snapshot.ship, quote.resource)}
            {@const paid = snapshot.ship.paid[quote.resource]}
            {@const uncontained = info.tier > snapshot.stats.maxGasTier}
            {@const toBuy = buyQty(quote.stock, quote.buy)}
            {@const toSell = sellQty(held)}
            {@const best = snapshot.bestKnown[quote.resource]}
            {@const margin = paid !== undefined && quote.sell !== null ? quote.sell - paid : null}
            <tr data-testid="market-{quote.resource}">
              <td class="name">
                <span class="gas-dot gas-{info.colour}" aria-hidden="true"></span>{info.name}
              </td>
              <td data-testid="stock-{quote.resource}">{quote.stock}</td>
              <td>{quote.buy ?? '—'}</td>
              {#if quote.sell !== null}
                <td>
                  {quote.sell}
                  {#if margin !== null}
                    <small class:good={margin > 0} class:bad={margin < 0}>
                      {margin >= 0 ? '+' : '−'}{Math.abs(Math.round(margin))}
                    </small>
                  {/if}
                </td>
              {/if}
              <td>
                <span data-testid="held-{quote.resource}">{held}</span>
                {#if paid !== undefined}
                  <small data-testid="paid-{quote.resource}">@{Math.round(paid)}</small>
                {/if}
              </td>
              <td class="trade">
                <button
                  aria-label="Buy {toBuy} {info.name}"
                  disabled={toBuy < 1 || quote.stock < toBuy || uncontained}
                  onclick={() => controller.buy(quote.resource, toBuy)}
                >
                  +
                </button>
                {#if quote.sell !== null}
                  <button
                    aria-label="Sell {toSell} {info.name}"
                    disabled={toSell < 1 || held < toSell}
                    onclick={() => controller.sell(quote.resource, toSell)}
                  >
                    −
                  </button>
                {/if}
              </td>
            </tr>
            {#if best && quote.sell !== null && best.sell > quote.sell}
              <tr class="aside">
                <td colspan="6">{best.sell} at {best.systemName}</td>
              </tr>
            {/if}
          {/each}
        </tbody>
      </table>
    {/if}
  {:else if tab === 'invest' && snapshot.stake}
    {@const stake = snapshot.stake}
    <div class="segments" aria-label="Stake level {stake.level} of {stake.max}">
      {#each range(stake.max) as i (i)}
        <span class:on={i < stake.level}></span>
      {/each}
    </div>
    <dl class="figures">
      <div>
        <dt>Level</dt>
        <dd>{stake.level}/{stake.max}</dd>
      </div>
      <div>
        <dt>Pays</dt>
        <dd>{stake.pays}/j</dd>
      </div>
      {#if stake.cost !== null}
        <div>
          <dt>Next</dt>
          <dd>{stake.next}/j</dd>
        </div>
        <div>
          <dt>Payback</dt>
          <dd>{Math.ceil(stake.cost / (stake.next - stake.pays))} j</dd>
        </div>
      {/if}
    </dl>
    {#if stake.locked}
      <p class="empty">{stake.locked}</p>
      {#if stake.color}
        <div
          class="meter"
          role="meter"
          aria-label="Standing toward Allied"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(stake.trust * 100)}
        >
          <span style:width="{stake.trust * 100}%"></span>
        </div>
      {/if}
    {:else if stake.cost !== null}
      <button
        class="primary wide"
        disabled={stake.cost > snapshot.ship.credits}
        onclick={() => controller.invest()}
      >
        Invest · {fmt(stake.cost)}
      </button>
    {/if}
  {:else if tab === 'embassy' && snapshot.embassy}
    {@const e = snapshot.embassy}
    {@const f = e.faction}
    <div class="embassy standing-{f.standing.id}">
      <div class="embassy-head">
        <span>
          <i class="dot" style:background={f.color} aria-hidden="true"></i>
          {f.name}
        </span>
        <small>{f.planets} worlds</small>
      </div>
      <div class="meter"><span style:width="{((f.reputation + 100) / 200) * 100}%"></span></div>
      <p class="standing-line">
        <span class="standing">{f.standing.name}</span>
        <small>
          {f.reputation > 0 ? '+' : ''}{f.reputation}{#if f.next}
            · {f.next.name} at {f.next.min > 0 ? '+' : ''}{f.next.min}{/if}
        </small>
      </p>
      <button
        class="wide"
        disabled={e.gift.cost > snapshot.ship.credits || f.reputation >= 100}
        onclick={() => controller.sendGift()}
      >
        Gift · {fmt(e.gift.cost)} <small>+{e.gift.gain}</small>
      </button>
      {#if e.relations.length > 0}
        <ul class="rows">
          {#each e.relations as r (r.name)}
            <li>
              <span><i class="dot" style:background={r.color} aria-hidden="true"></i>{r.name}</span>
              <small class:bad={r.relation === 'war'} class:good={r.relation !== 'war'}>
                {r.relation === 'war' ? 'War' : 'Pact'}
              </small>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  {:else if tab === 'crew'}
    <h3>Recruits</h3>
    {#if snapshot.recruits.length === 0}
      <p class="empty">None.</p>
    {:else}
      <ul class="cards">
        {#each snapshot.recruits as recruit (recruit.id)}
          <li>
            <CrewCard member={recruit}>
              <button
                class="primary hire"
                disabled={recruit.fee > snapshot.ship.credits || recruit.replaces !== null}
                onclick={() => controller.hire(recruit.id)}
                aria-label="Hire {recruit.name} for {recruit.fee} cr"
              >
                <span>Hire · {fmt(recruit.fee)}</span>
                <small class="wage">{recruit.wage}/j</small>
              </button>
            </CrewCard>
          </li>
        {/each}
      </ul>
    {/if}
    <h3>Aboard <small>{snapshot.crew.length}/5</small></h3>
    {#if snapshot.crew.length === 0}
      <p class="empty">None.</p>
    {:else}
      <ul class="cards">
        {#each snapshot.crew as member (member.id)}
          <li>
            <CrewCard {member}>
              <button
                onclick={() => controller.dismiss(member.id)}
                aria-label="Dismiss {member.name}"
              >
                Dismiss
              </button>
            </CrewCard>
          </li>
        {/each}
      </ul>
    {/if}
  {:else if tab === 'contracts'}
    {#if snapshot.bountyOffers.length > 0}
      <h3>Bounties</h3>
      <ul class="rows">
        {#each snapshot.bountyOffers as bounty (bounty.id)}
          <li>
            <span class="stack">
              <span>{bounty.target}</span>
              <small>{bounty.systemName} · {bounty.jumpsLeft}j · {bounty.factionName}</small>
            </span>
            <button
              disabled={snapshot.bounties.length >= 2}
              onclick={() => controller.acceptBounty(bounty.id)}
              aria-label="Hunt {bounty.target} for {bounty.reward} cr"
            >
              Hunt · {fmt(bounty.reward)}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    <h3>Posted</h3>
    {#if snapshot.offers.length === 0}
      <p class="empty">None.</p>
    {:else}
      <ul class="rows">
        {#each snapshot.offers as offer (offer.id)}
          {@const info = RESOURCES[offer.resource]}
          <li>
            <span class="stack">
              <span>
                <span class="gas-dot gas-{info.colour}" aria-hidden="true"></span>
                {offer.qty}
                {info.name} → {offer.toName}
              </span>
              <small>
                {offer.hops}
                {offer.hops === 1 ? 'jump' : 'jumps'} · {offer.jumpsLeft}j limit{#if offer.rush}
                  · <span class="rush">Rush</span>{/if}
              </small>
            </span>
            <button
              disabled={full}
              aria-label="Accept contract: {offer.qty} {info.name} to {offer.toName}"
              onclick={() => controller.acceptContract(offer.id)}
            >
              Accept · {fmt(offer.reward)}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    <h3>Under way ({snapshot.contracts.length}/{snapshot.career.contractSlots})</h3>
    {#if snapshot.contracts.length === 0}
      <p class="empty">None.</p>
    {:else}
      <ul class="rows">
        {#each snapshot.contracts as contract (contract.id)}
          {@const info = RESOURCES[contract.resource]}
          <li>
            <span class="stack">
              <span>
                <span class="gas-dot gas-{info.colour}" aria-hidden="true"></span>
                {contract.qty}
                {info.name} → {contract.toName}
              </span>
              <small>
                <span class:bad={contract.jumpsLeft <= 1}>{contract.jumpsLeft}j left</span>
                · {cargoOf(snapshot.ship, contract.resource)}/{contract.qty} aboard
              </small>
            </span>
            <span class="figure">{fmt(contract.reward)}</span>
          </li>
        {/each}
      </ul>
    {/if}
  {:else if shipyard && tab === 'appearance'}
    {@const frame = HULLS[look.hull]}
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
          <dd>
            <span
              class="hull-slots"
              aria-label="{frame.weapon} weapon, {frame.shield} shield, {frame.utility} utility slots"
            >
              {#each range(frame.weapon) as i (i)}<i class="w" title="Weapon slot"></i>{/each}
              {#each range(frame.shield) as i (i)}<i class="s" title="Shield slot"></i>{/each}
              {#each range(frame.utility) as i (i)}<i class="u" title="Utility slot"></i>{/each}
            </span>
          </dd>
        </div>
      </dl>
    </div>
    <h3>Hull</h3>
    <div class="hulls">
      {#each hulls as id (id)}
        {@const fitted = id === snapshot.ship.look.hull}
        {@const option = HULLS[id]}
        <button
          class="hull"
          aria-pressed={look.hull === id}
          aria-label="{option.name} hull"
          onclick={() => (draft = { ...look, hull: id })}
        >
          <ShipPreview look={{ ...look, hull: id }} size={40} />
          <span>{option.name}</span>
          <span
            class="hull-slots"
            aria-label="{option.weapon} weapon, {option.shield} shield, {option.utility} utility slots"
          >
            {#each range(option.weapon) as i (i)}<i class="w" title="Weapon slot"></i>{/each}
            {#each range(option.shield) as i (i)}<i class="s" title="Shield slot"></i>{/each}
            {#each range(option.utility) as i (i)}<i class="u" title="Utility slot"></i>{/each}
          </span>
          <small>{fitted ? 'Fitted' : fmt(option.price)}</small>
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
        disabled={cost === 0 || cost > snapshot.ship.credits}
        onclick={() => controller.refit(look)}
      >
        {cost === 0 ? 'No changes' : `Apply refit (${cost} cr)`}
      </button>
    </div>
  {:else if shipyard}
    <button class="wide" onclick={onOpenShip}>Manage ship</button>
    <h3>For sale</h3>
    {#if shipyard.modules.length === 0}
      <p class="empty">None.</p>
    {:else}
      <ul class="modules">
        {#each shipyard.modules as item, index (item.name)}
          <li>
            <ModuleIcon type={item.module.type} grade={item.module.grade} size={40} still />
            <span class="stack">
              <span>
                {item.name}{#if item.owned > 0}<small> ×{item.owned}</small>{/if}
              </span>
              <small>{item.slotKind} · {item.facts.join(' · ')}</small>
              {#each item.changes as c (c)}<small class="good">{c}</small>{/each}
            </span>
            <span class="buy">
              <span class="figure">{fmt(item.price)}</span>
              <span class="pair">
                <button
                  class="primary"
                  disabled={item.fitSlot === null || item.price > snapshot.ship.credits}
                  aria-label="Buy and fit {item.name} ({item.price} cr)"
                  onclick={() => controller.buyModule(index, true)}
                >
                  Fit
                </button>
                <button
                  disabled={item.price > snapshot.ship.credits || freeSpace < 2}
                  aria-label="Buy {item.name} to hold ({item.price} cr)"
                  onclick={() => controller.buyModule(index, false)}
                >
                  Hold
                </button>
              </span>
            </span>
          </li>
        {/each}
      </ul>
    {/if}
    {#if snapshot.ship.stored.length > 0}
      <h3>Sell</h3>
      <ul class="rows">
        {#each snapshot.ship.stored as module, index (`${index}:${module.type}${module.grade}`)}
          <li>
            <span class="with-icon">
              <ModuleIcon type={module.type} grade={module.grade} size={28} still />
              {moduleNameOf(module)}
            </span>
            <button onclick={() => controller.sellModule(index)}>
              Sell · {fmt(shipyard.resale[index] ?? 0)}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    <h3>Fitted</h3>
    <ul class="fitted" data-testid="fitted-parts">
      {#each Object.entries(snapshot.ship.fitted) as [slot, module] (slot)}
        {#if module}
          <li data-testid="fitted-{slot}" title={moduleNameOf(module)}>
            <ModuleIcon type={module.type} grade={module.grade} size={30} still />
            <span class="sr-only">{moduleNameOf(module)}</span>
          </li>
        {/if}
      {/each}
    </ul>
  {/if}

  {#if snapshot.message}
    <p class="message" role="alert">{snapshot.message}</p>
  {/if}
</dialog>

<style>
  .head-right {
    display: flex;
    align-items: center;
    gap: var(--space-4);
  }
  .wallet {
    color: var(--muted);
    font-size: 0.85rem;
  }
  .tabs {
    display: flex;
    gap: var(--space-5);
    margin: 0 calc(-1 * var(--space-5)) var(--space-5);
    padding: 0 var(--space-5);
    overflow-x: auto;
    overflow-y: hidden;
    overscroll-behavior: contain;
    touch-action: pan-x;
    border-bottom: 1px solid var(--line);
    scrollbar-width: none;
  }
  .tabs button {
    flex: none;
    min-height: 2.5rem;
    margin-bottom: -1px;
    padding: 0;
    border: 0;
    border-bottom: 1px solid transparent;
    border-radius: 0;
    color: var(--muted);
    background: none;
  }
  .tabs button:hover {
    color: var(--text);
    background: none;
  }
  .tabs button[aria-selected='true'] {
    border-bottom-color: var(--text);
    color: var(--text);
  }
  .count {
    margin-left: var(--space-1);
    color: var(--contract);
    font-size: 0.75rem;
  }
  .notices,
  .rows,
  .modules,
  .cards,
  .fitted {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .notices {
    margin-bottom: var(--space-5);
    border: 1px solid var(--line);
    border-radius: var(--radius);
  }
  .notices li,
  .rows li,
  .modules li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-3) 0;
    border-bottom: 1px solid var(--line);
  }
  .notices li {
    padding: var(--space-2) var(--space-3);
  }
  .notices li:last-child,
  .rows li:last-child,
  .modules li:last-child {
    border-bottom: 0;
  }
  .notices button,
  .rows button {
    flex: none;
    min-height: 2.25rem;
    padding: 0 var(--space-3);
  }
  .stack {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .stack small {
    font-size: 0.75rem;
  }
  .with-icon {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }
  .figure {
    color: var(--gold);
  }
  .good {
    color: var(--good);
  }
  .bad {
    color: var(--bad);
  }
  .rush {
    color: var(--gold);
  }
  .empty {
    margin: 0;
    color: var(--faint);
    font-size: 0.85rem;
  }
  .wide {
    width: 100%;
  }
  .segmented {
    display: inline-flex;
    margin-bottom: var(--space-4);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
  }
  .segmented button {
    min-width: 3.25rem;
    min-height: 2.25rem;
    border: 0;
    border-right: 1px solid var(--line-strong);
    border-radius: 0;
    color: var(--muted);
    font-size: 0.8rem;
  }
  .segmented button:last-child {
    border-right: 0;
  }
  .segmented button[aria-pressed='true'] {
    color: var(--bg);
    background: var(--text);
  }
  .market {
    width: 100%;
    border-collapse: collapse;
  }
  .market th {
    padding: 0 var(--space-3) var(--space-2) 0;
    border-bottom: 1px solid var(--line);
    color: var(--faint);
    font-size: 0.62rem;
    font-weight: 500;
    letter-spacing: 0.1em;
    text-align: left;
    text-transform: uppercase;
  }
  .market td {
    padding: var(--space-3) var(--space-3) var(--space-3) 0;
    border-bottom: 1px solid var(--line);
    white-space: nowrap;
  }
  .market small {
    font-size: 0.72rem;
  }
  .market .name {
    width: 100%;
  }
  .market .trade {
    padding-right: 0;
    text-align: right;
  }
  .market .trade button {
    width: 2.75rem;
    padding: 0;
    font-size: 1.1rem;
  }
  .market tr:has(+ .aside) td {
    border-bottom: 0;
  }
  .market .aside td {
    padding-top: 0;
    color: var(--faint);
    font-size: 0.72rem;
  }
  .segments {
    display: flex;
    gap: 3px;
    margin-bottom: var(--space-5);
  }
  .segments span {
    flex: 1;
    height: 3px;
    background: var(--line-strong);
  }
  .segments span.on {
    background: var(--text);
  }
  .hull-slots {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    justify-content: center;
    min-height: 6px;
  }
  .figures .hull-slots {
    justify-content: flex-start;
    padding-top: 0.35em;
  }
  .hull-slots i {
    width: 6px;
    height: 6px;
    border-radius: 2px;
  }
  .hull-slots i.w {
    background: #ff7a5a;
  }
  .hull-slots i.s {
    background: #5ad1ff;
  }
  .hull-slots i.u {
    background: #ffd34d;
  }
  .figures {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: var(--space-3);
    margin: 0 0 var(--space-5);
  }
  .figures dt {
    color: var(--faint);
    font-size: 0.62rem;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }
  .figures dd {
    margin: 0;
  }
  .meter {
    height: 1px;
    margin: var(--space-3) 0;
    background: var(--line-strong);
  }
  .meter > span {
    display: block;
    height: 100%;
    background: var(--text);
  }
  .embassy-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
  }
  .dot {
    display: inline-block;
    width: 6px;
    height: 6px;
    margin-right: var(--space-2);
    border-radius: 50%;
    vertical-align: 0.1em;
  }
  .standing-line {
    margin: 0 0 var(--space-5);
  }
  .standing {
    margin-right: var(--space-2);
  }
  .standing-hostile .standing,
  .standing-wary .standing {
    color: var(--bad);
  }
  .standing-friendly .standing,
  .standing-honoured .standing,
  .standing-allied .standing {
    color: var(--good);
  }
  .embassy .rows {
    margin-top: var(--space-4);
  }
  .cards {
    gap: var(--space-2);
  }
  .modules li {
    align-items: flex-start;
  }
  .modules .stack {
    flex: 1;
  }
  .buy {
    display: grid;
    justify-items: end;
    gap: var(--space-2);
  }
  .pair {
    display: flex;
    gap: var(--space-1);
  }
  .pair button {
    min-width: 3.5rem;
    min-height: 2.25rem;
    padding: 0 var(--space-3);
  }
  .fitted {
    grid-template-columns: repeat(auto-fill, 2.25rem);
    gap: var(--space-2);
  }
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
  .hire {
    display: grid;
    justify-items: center;
    padding-block: var(--space-1);
    line-height: 1.15;
  }
  .hire .wage {
    font-size: 0.7rem;
    opacity: 0.7;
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
  .message {
    position: sticky;
    bottom: 0;
    margin: var(--space-5) 0 0;
    padding: var(--space-3) 0;
    border-top: 1px solid var(--line);
    color: var(--bad);
    background: #0a0d16;
    font-size: 0.85rem;
  }
</style>

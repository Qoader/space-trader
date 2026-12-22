<script lang="ts">
  import type { GameController } from '../app/gameController';
  import type { GameSnapshot } from '../app/snapshot';
  import { RESOURCES } from '../domain/economy/resources';
  import { cargoOf, holdUsed } from '../domain/ship/ship';
  import { HULL_IDS, PAINT_IDS, PAINTS, type ShipLook } from '../domain/ship/appearance';
  import { HULLS, refitCost } from '../domain/ship/hulls';
  import { MODULES } from '../domain/ship/modules';
  import ModuleIcon from './ModuleIcon.svelte';
  import { fly, scale } from 'svelte/transition';
  import { backOut } from 'svelte/easing';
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
  /** The catalogue card just bought from: it flashes. */
  let bought = $state<number | null>(null);
  function buyFrom(index: number, fit: boolean) {
    controller.buyModule(index, fit);
    bought = null;
    requestAnimationFrame(() => (bought = index));
    setTimeout(() => bought === index && (bought = null), 900);
  }
  let tab = $state<
    'market' | 'contracts' | 'crew' | 'invest' | 'embassy' | 'shipyard' | 'appearance'
  >('market');
  /** Bumped on each gift, to replay the gift's sparkle. */
  let gifts = $state(0);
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
      ? `${market.civilization.name} · tech ${market.civilization.techLevel}`
      : `${market.refinery.owner ? `${market.refinery.owner} refinery` : 'Independent refinery'} · tech ${market.refinery.techLevel}`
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
        {subtitle}{#if snapshot.space.kind === 'independent' && snapshot.market?.kind === 'settlement'}
          <span class="black-market" title="Independent worlds pay more for imports">
            ☠ Black market +20%
          </span>{/if}
      </p>
    </div>
    <button onclick={() => controller.undock()}>Undock</button>
    {#if snapshot.faction?.inhabited}
      <span
        class="station-banner standing-{snapshot.faction.standing.id}"
        style:--faction={snapshot.faction.color}
        aria-hidden="true"
      >
        <span class="faction-flag">{snapshot.faction.ethosIcon}</span>
        {snapshot.faction.name} · <strong>{snapshot.faction.standing.name}</strong>
      </span>
    {:else if snapshot.space.kind === 'independent'}
      <span class="station-banner station-banner-free" aria-hidden="true">
        <span class="faction-flag">☠</span> Independent world · no law here
      </span>
    {/if}
  </header>

  <div class="tabs" role="tablist">
    <button role="tab" aria-selected={tab === 'market'} onclick={() => (tab = 'market')}>
      Market
    </button>
    {#if buysGas}
      <button role="tab" aria-selected={tab === 'contracts'} onclick={() => (tab = 'contracts')}>
        Contracts
        {#if snapshot.offers.length + snapshot.bountyOffers.length > 0}
          <span
            class="tab-badge"
            class:wanted-badge={snapshot.bountyOffers.length > 0}
            aria-label="{snapshot.offers.length + snapshot.bountyOffers.length} posted"
          >
            {snapshot.offers.length + snapshot.bountyOffers.length}
          </span>
        {/if}
      </button>
    {/if}
    {#if buysGas}
      <button role="tab" aria-selected={tab === 'crew'} onclick={() => (tab = 'crew')}>
        Cantina
        {#if snapshot.recruits.length > 0}
          <span class="tab-badge" aria-label="{snapshot.recruits.length} recruits">
            {snapshot.recruits.length}
          </span>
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
        Invest{#if snapshot.stake.locked}<span class="tab-lock" aria-label="locked">🔒</span>{/if}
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

  {#if shipyard && shipyard.repairCost > 0}
    <div class="repair-banner">
      <span class="repair-icon" aria-hidden="true">🔧</span>
      <span>
        <small>Hull damaged</small>
        <strong>
          {Math.round((snapshot.ship.hull / snapshot.stats.maxHull) * 100)}% · {snapshot.stats
            .maxHull - Math.round(snapshot.ship.hull)} points to fix
        </strong>
      </span>
      <button
        disabled={snapshot.ship.credits < REPAIR_PRICE_PER_POINT}
        onclick={() => controller.repair()}
        aria-label="Repair hull"
      >
        Repair · {Math.min(
          shipyard.repairCost,
          snapshot.ship.credits - (snapshot.ship.credits % 4)
        )} cr
      </button>
    </div>
  {/if}
  {#each deliverable as contract (contract.id)}
    {@const info = RESOURCES[contract.resource]}
    <div class="deliver-banner">
      <span class="deliver-icon" aria-hidden="true">▣</span>
      <span>
        <small>Contract from {contract.fromName}</small>
        <strong>{contract.qty} {info.name}</strong>
      </span>
      <button class="primary" onclick={() => controller.deliverContract(contract.id)}>
        Deliver · {contract.reward} cr
      </button>
    </div>
  {/each}
  {#if buysGas}
    {#each shortHere as contract (contract.id)}
      <p class="deliver-short">
        ▣ {contract.fromName} contract needs {contract.qty}
        {RESOURCES[contract.resource].name}: you carry {cargoOf(snapshot.ship, contract.resource)}.
      </p>
    {/each}
  {/if}

  <p class="wallet">
    Credits <strong data-testid="station-credits">{snapshot.ship.credits}</strong>
  </p>

  {#if tab === 'market'}
    <div class="quantity" role="group" aria-label="Trade quantity">
      {#each QUANTITIES as q (q)}
        <button aria-pressed={qty === q} onclick={() => (qty = q)}>
          {q === 'max' ? 'Max' : `×${q}`}
        </button>
      {/each}
    </div>
    <table class="market">
      <thead>
        <tr>
          <th>Good</th>
          <th>Stock</th>
          <th>Buy</th>
          {#if buysGas}<th>Sell</th>{/if}
          <th>Held</th>
          <th></th>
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
          <tr
            data-testid="market-{quote.resource}"
            class:profitable={margin !== null && margin > 0}
            class:losing={margin !== null && margin < 0}
          >
            <td>
              <span class="gas-dot gas-{info.colour}" aria-hidden="true"></span>{info.name}
            </td>
            <td data-testid="stock-{quote.resource}">{quote.stock}</td>
            <td>
              {quote.buy ?? '—'}
              {#if toBuy > 1 && quote.buy !== null}
                <small>{quote.buy * toBuy}</small>
              {/if}
            </td>
            {#if quote.sell !== null}
              <td>
                {quote.sell}
                {#if toSell > 1}
                  <small>{quote.sell * toSell}</small>
                {/if}
              </td>
            {/if}
            <td>
              <span data-testid="held-{quote.resource}">{held}</span>
              {#if paid !== undefined}
                <small data-testid="paid-{quote.resource}" title="Average price paid">
                  @{Math.round(paid)}
                </small>
              {/if}
              {#if margin !== null}
                <small class="margin" title="Profit per unit if sold here">
                  {margin >= 0 ? '+' : '−'}{Math.abs(Math.round(margin))}/u
                </small>
              {/if}
              {#if best && quote.sell !== null && best.sell > quote.sell}
                <small class="best-known" title="Best price known elsewhere">
                  {best.sell} @ {best.systemName}
                </small>
              {/if}
            </td>
            <td class="actions">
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
        {/each}
      </tbody>
    </table>
    {#if snapshot.quotes.length === 0}
      <p class="market-note">Nothing for sale here.</p>
    {/if}
  {:else if tab === 'invest' && snapshot.stake}
    {@const stake = snapshot.stake}
    <div class="invest">
      <p class="invest-lead">
        Buy into {planet.name}'s refinery: every level pays a dividend on each jump you make,
        wherever you are.
      </p>
      <div class="stake-meter" aria-label="Stake level {stake.level} of {stake.max}">
        {#each Array.from({ length: stake.max }, (_, i) => i) as i (i)}
          <span class:owned={i < stake.level}></span>
        {/each}
      </div>
      <dl class="invest-figures">
        <div>
          <dt>Stake</dt>
          <dd>{stake.level}/{stake.max}</dd>
        </div>
        <div>
          <dt>Pays now</dt>
          <dd>{stake.pays} cr/jump</dd>
        </div>
        {#if stake.cost !== null}
          <div>
            <dt>Next level</dt>
            <dd class="gain">{stake.next} cr/jump</dd>
          </div>
          <div>
            <dt>Pays back in</dt>
            <dd>{Math.ceil(stake.cost / (stake.next - stake.pays))} jumps</dd>
          </div>
        {/if}
      </dl>
      {#if stake.locked}
        <div class="trust" style:--faction={stake.color ?? 'var(--bad)'}>
          <p class="trust-lead">
            <span class="trust-lock" aria-hidden="true">🔒</span>{stake.locked}
          </p>
          {#if stake.color}
            <div
              class="trust-meter"
              role="meter"
              aria-label="Standing toward Allied"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(stake.trust * 100)}
            >
              <span class="trust-fill" style:--trust={stake.trust}></span>
              <span class="trust-goal" aria-hidden="true">★ Allied</span>
            </div>
            <p class="trust-note">
              Allies who fall to Hostile lose every stake this faction sold them.
            </p>
          {/if}
        </div>
      {:else if stake.cost !== null}
        <button
          class="primary invest-button"
          disabled={stake.cost > snapshot.ship.credits}
          onclick={() => controller.invest()}
        >
          Invest {stake.cost} cr
        </button>
      {:else}
        <p class="invest-lead">You own the largest stake. ★</p>
      {/if}
      {#if snapshot.income > 0}
        <p class="invest-total">All stakes: <strong>+{snapshot.income} cr</strong> per jump</p>
      {/if}
    </div>
  {:else if tab === 'embassy' && snapshot.embassy}
    {@const e = snapshot.embassy}
    {@const f = e.faction}
    <div class="embassy standing-{f.standing.id}" style:--faction={f.color}>
      <div class="embassy-crest" aria-hidden="true">
        <span class="embassy-flag">{f.ethosIcon}</span>
      </div>
      <h3>{f.name}</h3>
      <p class="embassy-sub">{f.sizeName} · {f.planets} worlds · {f.ethosName}</p>
      <div class="faction-meter embassy-meter" aria-hidden="true">
        <span class="faction-meter-fill" style:--rep={(f.reputation + 100) / 200}></span>
        {#each [-30, -10, 15, 45, 80] as mark (mark)}
          <i style:--at={(mark + 100) / 200}></i>
        {/each}
      </div>
      <p class="embassy-standing">
        <strong>{f.standing.name}</strong> ({f.reputation > 0 ? '+' : ''}{f.reputation}){#if f.next}
          · next: {f.next.name} at {f.next.min > 0 ? '+' : ''}{f.next.min}{/if}
      </p>
      <p class="embassy-likes">They admire captains who {f.likes.toLowerCase()}.</p>
      {#if f.next?.id === 'allied'}
        <p class="embassy-likes">Allies may buy refinery stakes, and fly with escorts.</p>
      {/if}
      {#key gifts}
        <button
          class="primary gift-button"
          class:gifted={gifts > 0}
          disabled={e.gift.cost > snapshot.ship.credits || f.reputation >= 100}
          onclick={() => {
            controller.sendGift();
            gifts++;
          }}
        >
          🎁 Send a gift · {e.gift.cost.toLocaleString('en-US')} cr
          <small>standing +{e.gift.gain}</small>
        </button>
      {/key}
      {#if e.relations.length > 0}
        <ul class="embassy-relations">
          {#each e.relations as r (r.name)}
            <li style:--other={r.color}>
              <span class="relation {r.relation}">{r.relation === 'war' ? '⚔ war' : '✦ pact'}</span>
              {r.name}
            </li>
          {/each}
        </ul>
        <p class="embassy-likes">Pleasing them pleases their partners and angers their enemies.</p>
      {/if}
    </div>
  {:else if tab === 'crew'}
    <h3 class="services-heading">Looking for a berth</h3>
    {#if snapshot.recruits.length === 0}
      <p class="services-empty">Nobody here wants to ship out. Try again after your next jump.</p>
    {:else}
      <ul class="crew-list">
        {#each snapshot.recruits as recruit (recruit.id)}
          <li>
            <CrewCard member={recruit}>
              <button
                class="primary"
                disabled={recruit.fee > snapshot.ship.credits || recruit.replaces !== null}
                onclick={() => controller.hire(recruit.id)}
                aria-label="Hire {recruit.name} for {recruit.fee} cr"
              >
                Hire · {recruit.fee} cr
              </button>
              {#if recruit.replaces}<small>{recruit.replaces} has the post</small>{/if}
            </CrewCard>
          </li>
        {/each}
      </ul>
    {/if}
    <h3 class="services-heading">
      Your crew · {snapshot.crew.length}/5{snapshot.wages > 0
        ? ` · ${snapshot.wages} cr per jump`
        : ''}
    </h3>
    {#if snapshot.crew.length === 0}
      <p class="services-empty">
        No officers aboard. Each role boosts the ship and learns on the job.
      </p>
    {:else}
      <ul class="crew-list">
        {#each snapshot.crew as member (member.id)}
          <li>
            <CrewCard {member}>
              <button
                class="small"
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
    {#each snapshot.bountyOffers as bounty (bounty.id)}
      <div class="wanted-poster">
        <span class="wanted-skull" aria-hidden="true">☠</span>
        <span class="wanted-body">
          <small>Wanted by the {bounty.factionName}</small>
          <strong>{bounty.target}</strong>
          <span>Last seen at {bounty.systemName} · {bounty.jumpsLeft} jumps to catch them</span>
        </span>
        <button
          class="primary danger"
          disabled={snapshot.bounties.length >= 2}
          onclick={() => controller.acceptBounty(bounty.id)}
          aria-label="Hunt {bounty.target} for {bounty.reward} cr"
        >
          Hunt · {bounty.reward.toLocaleString('en-US')} cr
        </button>
      </div>
    {/each}
    <h3 class="services-heading">Posted here</h3>
    {#if snapshot.offers.length === 0}
      <p class="services-empty">No contracts posted. Come back after your next jump.</p>
    {:else}
      <ul class="contracts">
        {#each snapshot.offers as offer (offer.id)}
          {@const info = RESOURCES[offer.resource]}
          <li class="contract-card" class:rush={offer.rush}>
            <div class="contract-main">
              <span class="gas-dot gas-{info.colour}" aria-hidden="true"></span>
              <span>
                <strong>
                  {offer.qty}
                  {info.name}{#if offer.rush}<span class="rush-tag">RUSH</span>{/if}
                </strong>
                <small>
                  to {offer.toName} · {offer.hops}
                  {offer.hops === 1 ? 'jump' : 'jumps'} away · {offer.jumpsLeft} jumps allowed
                </small>
              </span>
            </div>
            <button
              class="contract-accept"
              disabled={full}
              aria-label="Accept contract: {offer.qty} {info.name} to {offer.toName}"
              onclick={() => controller.acceptContract(offer.id)}
            >
              <span class="contract-reward">{offer.reward} cr</span>
              <small>{full ? 'Hold full' : 'Accept'}</small>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    <h3 class="services-heading">
      Under way ({snapshot.contracts.length}/{snapshot.career.contractSlots})
    </h3>
    {#if snapshot.contracts.length === 0}
      <p class="services-empty">None yet.</p>
    {:else}
      <ul class="contracts">
        {#each snapshot.contracts as contract (contract.id)}
          {@const info = RESOURCES[contract.resource]}
          <li
            class="contract-card active"
            class:rush={contract.rush}
            class:urgent={contract.jumpsLeft <= 1}
          >
            <div class="contract-main">
              <span class="gas-dot gas-{info.colour}" aria-hidden="true"></span>
              <span>
                <strong>{contract.qty} {info.name} → {contract.toName}</strong>
                <small>
                  {contract.jumpsLeft}
                  {contract.jumpsLeft === 1 ? 'jump' : 'jumps'} left · aboard {cargoOf(
                    snapshot.ship,
                    contract.resource
                  )}/{contract.qty}
                </small>
              </span>
            </div>
            <span class="contract-reward">{contract.reward} cr</span>
          </li>
        {/each}
      </ul>
    {/if}
  {:else if shipyard && tab === 'appearance'}
    <div class="refit">
      <div class="refit-preview">
        <ShipPreview {look} size={128} thrust label="Preview: {HULLS[look.hull].name} hull" />
        {#key look.hull}
          <div class="frame-card" in:fly={{ y: 8, duration: 260 }}>
            <strong>{HULLS[look.hull].name} · {HULLS[look.hull].role}</strong>
            <p>{HULLS[look.hull].blurb}</p>
            <ul class="frame-stats">
              <li>Hull <b>{HULLS[look.hull].hull}</b></li>
              <li>Dodge <b>{Math.round(HULLS[look.hull].dodge * 100)}%</b></li>
              <li>Cargo <b>+{HULLS[look.hull].cargo}</b></li>
              <li class="w">Weapons <b>{HULLS[look.hull].weapon}</b></li>
              <li class="s">Shields <b>{HULLS[look.hull].shield}</b></li>
              <li class="u">Utility <b>{HULLS[look.hull].utility}</b></li>
            </ul>
          </div>
        {/key}
      </div>
      <fieldset>
        <legend>Hull</legend>
        <div class="hulls">
          {#each hulls as id (id)}
            {@const fitted = id === snapshot.ship.look.hull}
            {@const frame = HULLS[id]}
            <button
              class="hull"
              aria-pressed={look.hull === id}
              aria-label="{frame.name} hull"
              onclick={() => (draft = { ...look, hull: id })}
            >
              <ShipPreview look={{ ...look, hull: id }} size={44} />
              <span>{frame.name}</span>
              <small class="hull-role">{frame.role}</small>
              <span
                class="hull-slots"
                aria-label="{frame.weapon} weapon, {frame.shield} shield, {frame.utility} utility slots"
              >
                {#each Array.from({ length: frame.weapon }, (_, i) => i) as i (i)}<i
                    class="w"
                    title="Weapon slot"
                  ></i>{/each}
                {#each Array.from({ length: frame.shield }, (_, i) => i) as i (i)}<i
                    class="s"
                    title="Shield slot"
                  ></i>{/each}
                {#each Array.from({ length: frame.utility }, (_, i) => i) as i (i)}<i
                    class="u"
                    title="Utility slot"
                  ></i>{/each}
              </span>
              <small>{fitted ? 'Fitted' : `${frame.price} cr`}</small>
            </button>
          {/each}
        </div>
      </fieldset>
      {#each SLOTS as slot (slot.key)}
        <fieldset>
          <legend>{slot.label}</legend>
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
        </fieldset>
      {/each}
      <div class="refit-actions">
        <button disabled={cost === 0} onclick={() => (draft = null)}>Reset</button>
        <button
          class="primary"
          disabled={cost === 0 || cost > snapshot.ship.credits}
          onclick={() => controller.refit(look)}
        >
          {cost === 0 ? 'No changes' : `Apply refit (${cost} cr)`}
        </button>
      </div>
    </div>
  {:else if shipyard}
    <div class="yard-head">
      <span class="doctrine-chip" title={snapshot.doctrine.counter}>
        <span aria-hidden="true">{snapshot.doctrine.icon}</span>
        {snapshot.doctrine.name} doctrine
        <small>{snapshot.doctrine.blurb}</small>
      </span>
      <button class="manage-ship" onclick={onOpenShip}>⚙ Manage ship</button>
    </div>
    <h3 class="services-heading">Modules for sale</h3>
    {#if shipyard.modules.length === 0}
      <p class="services-empty">No modules for sale.</p>
    {:else}
      <ul class="catalogue">
        {#each shipyard.modules as item, index (item.name)}
          <li
            class="module-card"
            class:flash={bought === index}
            in:fly={{ y: 10, duration: 260, delay: index * 45 }}
          >
            <span class="module-art">
              <ModuleIcon type={item.module.type} grade={item.module.grade} size={52} />
              {#if item.owned > 0}
                <span class="owned" title="Aboard already">×{item.owned}</span>
              {/if}
            </span>
            <span class="module-info">
              <strong>{item.name}</strong>
              <small>{item.slotKind} · {MODULES[item.module.type].blurb}</small>
              <span class="module-facts">
                {#each item.facts as fact (fact)}<em>{fact}</em>{/each}
              </span>
              {#if item.changes.length > 0}
                <span class="module-changes">
                  {#each item.changes as c (c)}<em>▲ {c}</em>{/each}
                </span>
              {/if}
            </span>
            <span class="module-buy">
              <b class="module-price">{item.price.toLocaleString('en-US')} cr</b>
              <button
                class="primary"
                disabled={item.fitSlot === null || item.price > snapshot.ship.credits}
                aria-label="Buy and fit {item.name} ({item.price} cr)"
                onclick={() => buyFrom(index, true)}
              >
                Buy &amp; fit
              </button>
              <button
                disabled={item.price > snapshot.ship.credits || freeSpace < 2}
                aria-label="Buy {item.name} to hold ({item.price} cr)"
                onclick={() => buyFrom(index, false)}
              >
                To hold
              </button>
            </span>
          </li>
        {/each}
      </ul>
    {/if}
    {#if snapshot.ship.stored.length > 0}
      <h3 class="services-heading">Sell from your hold</h3>
      <ul class="catalogue resale">
        {#each snapshot.ship.stored as module, index (`${index}:${module.type}${module.grade}`)}
          <li class="module-card small" in:scale={{ start: 0.9, duration: 240, easing: backOut }}>
            <ModuleIcon type={module.type} grade={module.grade} size={36} still />
            <span class="module-info"><strong>{moduleNameOf(module)}</strong></span>
            <button onclick={() => controller.sellModule(index)}>
              Sell · {shipyard.resale[index]} cr
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    <h3 class="services-heading">Fitted</h3>
    <ul class="fitted-strip" data-testid="fitted-parts">
      {#each Object.entries(snapshot.ship.fitted) as [slot, module] (slot)}
        {#if module}
          <li data-testid="fitted-{slot}" title={moduleNameOf(module)}>
            {#key module.type + module.grade}
              <span in:scale={{ start: 0.3, duration: 420, easing: backOut }}>
                <ModuleIcon type={module.type} grade={module.grade} size={34} still />
              </span>
            {/key}
            <span class="sr-only">{moduleNameOf(module)}</span>
          </li>
        {/if}
      {/each}
    </ul>
  {/if}

  {#if snapshot.message}
    <p class="station-message" role="alert">{snapshot.message}</p>
  {/if}
</dialog>

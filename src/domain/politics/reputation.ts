import { roundTo } from '../../core/math';
import type { Galaxy } from '../world/galaxy';
import { findFaction, neighbours, type Faction } from './factions';

/**
 * The captain's standing with each faction met, from −100 to 100. Trading, deliveries and deeds
 * a faction's ethos favours raise it (micro loop); crossing a threshold promotes the standing,
 * which pays at once in better prices and contracts (session loop); allying every power around
 * is the long game (macro loop). Helping a faction spills over: its pact partners like you a
 * little more, its enemies a little less, so standing is a choice, not a grind.
 */
export type Reputation = Record<string, number>;

export type StandingId = 'hostile' | 'wary' | 'neutral' | 'friendly' | 'honoured' | 'allied';

export type Standing = {
  id: StandingId;
  name: string;
  /** Lowest reputation of the standing. */
  min: number;
  /** Added to what its settlements pay for imports. */
  saleBonus: number;
  /** Added to the rewards of the contracts its settlements post. */
  contractBonus: number;
  /** Taken off its shipyards' prices. */
  discount: number;
};

export const STANDINGS: readonly Standing[] = [
  { id: 'hostile', name: 'Hostile', min: -100, saleBonus: -0.05, contractBonus: 0, discount: 0 },
  { id: 'wary', name: 'Wary', min: -30, saleBonus: -0.05, contractBonus: 0, discount: 0 },
  { id: 'neutral', name: 'Neutral', min: -10, saleBonus: 0, contractBonus: 0, discount: 0 },
  {
    id: 'friendly',
    name: 'Friendly',
    min: 15,
    saleBonus: 0.05,
    contractBonus: 0.1,
    discount: 0.05
  },
  { id: 'honoured', name: 'Honoured', min: 45, saleBonus: 0.1, contractBonus: 0.2, discount: 0.1 },
  { id: 'allied', name: 'Allied', min: 80, saleBonus: 0.15, contractBonus: 0.35, discount: 0.2 }
];

/** Below this a faction's settlements refuse docking. */
export const HOSTILE_BELOW = -30;
/** Reputation a faction you first meet holds, and the start faction's. */
export const HOME_REPUTATION = 10;
/** Share of a change that spills over to pact partners (+) and enemies (−). */
export const SPILLOVER = 0.5;

export const standingFor = (value: number): Standing =>
  [...STANDINGS].reverse().find((s) => value >= s.min) ?? STANDINGS[0]!;

/** The next standing up, or null at the top. */
export const nextStanding = (standing: Standing): Standing | null =>
  STANDINGS[STANDINGS.indexOf(standing) + 1] ?? null;

export const reputationWith = (reputation: Reputation, factionId: string): number =>
  reputation[factionId] ?? 0;

/** At or below this a faction hunts the captain: its warships strike on arrival in its space. */
export const VENGEFUL_BELOW = -60;

/** At or below this a power's hatred is at its deepest: it sends the heaviest ships it can. */
export const LOATHING_FROM = -85;

/**
 * Grades a power's warships and merchants, met in its own space, are built above the region's
 * tier, from the standing with it: none while it is Wary or better, then one at Hostile, two at
 * Vengeful and three at the bottom. Whatever the tier, a power that hates the captain sends ships
 * the captain must fear.
 */
export const hostilityGrade = (reputation: number): number =>
  reputation <= LOATHING_FROM
    ? 3
    : reputation <= VENGEFUL_BELOW
      ? 2
      : reputation < HOSTILE_BELOW
        ? 1
        : 0;

/**
 * What lifting a ban costs: a fine scaled, like the gas, by how rich the faction's space is, and
 * by how deep the grudge runs below Hostile, so a pirate cannot buy a clean slate after every
 * raid for the price of one.
 */
export const amnestyFee = (tier: number, reputation = HOSTILE_BELOW): number =>
  roundTo(250 * 10 ** tier * (1 + Math.max(0, HOSTILE_BELOW - reputation) / 10), 50);

export type ReputationChange = { faction: Faction; from: number; to: number };

const clamp = (v: number) => Math.max(-100, Math.min(100, Math.round(v * 10) / 10));

/**
 * Changes the standing with `factionId` by `delta`, spilling a share over to its neighbours by
 * their relation (`spill` of it, `delta` unless given). Neighbours not met yet are met now. Returns the new reputation and every
 * change made, the faction's own first.
 */
export function adjustReputation(
  reputation: Reputation,
  galaxy: Galaxy,
  factionId: string,
  delta: number,
  spill = delta
): { reputation: Reputation; changes: ReputationChange[] } {
  if (delta === 0) return { reputation, changes: [] };
  const next = { ...reputation };
  const changes: ReputationChange[] = [];
  const apply = (faction: Faction, d: number) => {
    const from = next[faction.id] ?? 0;
    const to = clamp(from + d);
    if (to === from) return;
    next[faction.id] = to;
    changes.push({ faction, from, to });
  };
  const faction = findFaction(galaxy, factionId);
  apply(faction, delta);
  for (const { faction: other, relation } of neighbours(galaxy, faction)) {
    if (relation === 'pact') apply(other, spill * SPILLOVER);
    else if (relation === 'war') apply(other, -spill * SPILLOVER);
  }
  return { reputation: next, changes };
}

/** Standing that fades toward neutral (0) on every jump, either way: 1 point every 10 jumps. */
export const DRIFT_PER_JUMP = 0.1;

/**
 * One jump's drift: every faction met forgets a little, warm or cold, until it stands at 0.
 * Favour has to be kept up, and grudges fade. No spillover: nobody did anything. Returns the
 * new reputation and the changes made.
 */
export function driftReputation(
  reputation: Reputation,
  galaxy: Galaxy,
  step = DRIFT_PER_JUMP
): { reputation: Reputation; changes: ReputationChange[] } {
  const next = { ...reputation };
  const changes: ReputationChange[] = [];
  for (const [id, from] of Object.entries(reputation)) {
    if (from === 0) continue;
    const to = from > 0 ? clamp(Math.max(0, from - step)) : clamp(Math.min(0, from + step));
    if (to === from) continue;
    next[id] = to;
    changes.push({ faction: findFaction(galaxy, id), from, to });
  }
  return changes.length > 0 ? { reputation: next, changes } : { reputation, changes };
}

/** Records a faction as met, at `value` if it is new. */
export const meet = (reputation: Reputation, factionId: string, value = 0): Reputation =>
  factionId in reputation ? reputation : { ...reputation, [factionId]: value };

/** Profit, at the prices of the gas's tier, that earns one point of standing with the buyer. */
export const PROFIT_PER_POINT = 200;

/**
 * Standing a profitable sale earns with the buyer's faction: in proportion to the profit at the
 * price scale of the gas sold, with no cap, so splitting a cargo into many small sales never earns
 * more (rounded down to a tenth, it earns less), and rich gas sold in a poor market earns no more
 * than in its own. Mercantile powers value trade twice as much.
 */
export function saleReputation(profit: number, gasTier: number, mercantile: boolean): number {
  if (profit <= 0) return 0;
  const points = profit / (PROFIT_PER_POINT * 10 ** (gasTier - 1));
  return Math.floor(points * (mercantile ? 2 : 1) * 10) / 10;
}

/** Standing a gift buys. */
export const GIFT_GAIN = 4;

/**
 * What a gift to a faction costs: dearer in richer space and the warmer the standing already is,
 * so gifts open doors but never replace deeds.
 */
export const giftCost = (tier: number, reputation: number): number =>
  roundTo(250 * 10 ** tier * (1 + Math.max(0, reputation) / 20), 10);

/**
 * Standing a purchase of `price` at a faction's shipyard earns: half what a gift of the same price
 * would, so buying modules to sell them back for half is never a cheaper way to court a power.
 */
export const purchaseReputation = (tier: number, reputation: number, price: number): number =>
  Math.floor((10 * GIFT_GAIN * price) / (2 * giftCost(tier, reputation))) / 10;

/** Where attacking a power's ship drops the standing with it, if it stood higher: Hostile. */
export const RAIDED_STANDING = HOSTILE_BELOW - 10;
/** Standing every attack on a power's ship costs, on top of turning it hostile. */
export const RAID_PENALTY = 15;

/**
 * What attacking one of a faction's ships does to the standing with it: an attack turns it
 * hostile at once, whatever it was, and never costs less than `RAID_PENALTY`. Only the
 * penalty spills over to its neighbours: they hear of the deed, not of the grudge it settles.
 */
export function raidReputation(current: number): { delta: number; spill: number } {
  const delta = Math.min(-RAID_PENALTY, RAIDED_STANDING - current);
  return { delta, spill: -RAID_PENALTY };
}

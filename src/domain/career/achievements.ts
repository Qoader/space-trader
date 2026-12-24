import type { CareerStats } from './career';

/**
 * Achievements: one-off medals, each a distinct feat that the steady career tracks do not ask
 * for, so a session always has a few odd jobs within reach beside the main goals. They are
 * checked after every change, in order.
 */
export type AchievementContext = {
  stats: CareerStats;
  /** Refinery stakes owned, and the highest level among them. */
  stakes: number;
  topStake: number;
  /** Credits on hand. */
  credits: number;
  /** Standing with every faction met, −100 to 100. */
  reputations: number[];
  /** Factions whose territory the captain has entered. */
  contacts: number;
  /** Levels of the crew aboard. */
  crew: number[];
  /** Levels of the captain's outposts. */
  outposts: number[];
};

export type Achievement = {
  id: string;
  name: string;
  detail: string;
  icon: string;
  done: (context: AchievementContext) => boolean;
};

export const ACHIEVEMENTS: readonly Achievement[] = [
  {
    id: 'first-profit',
    name: 'Open for business',
    detail: 'Sell at a profit',
    icon: '◆',
    done: (c) => c.stats.bestSale > 0
  },
  {
    id: 'big-sale',
    name: 'Big score',
    detail: 'Make 500 cr on one sale',
    icon: '💰',
    done: (c) => c.stats.bestSale >= 500
  },
  {
    id: 'huge-sale',
    name: 'Market maker',
    detail: 'Make 5,000 cr on one sale',
    icon: '💎',
    done: (c) => c.stats.bestSale >= 5000
  },
  {
    id: 'courier',
    name: 'Courier',
    detail: 'Deliver 3 contracts',
    icon: '▣',
    done: (c) => c.stats.contracts >= 3
  },
  {
    id: 'rush',
    name: 'Against the clock',
    detail: 'Deliver a rush contract',
    icon: '⚡',
    done: (c) => c.stats.rushes >= 1
  },
  {
    id: 'survivor',
    name: 'Survivor',
    detail: 'Come through 5 encounters',
    icon: '🛡',
    done: (c) => c.stats.encounters >= 5
  },
  {
    id: 'investor',
    name: 'Investor',
    detail: 'Own stakes in 3 refineries',
    icon: '◈',
    done: (c) => c.stakes >= 3
  },
  {
    id: 'baron',
    name: 'Refinery baron',
    detail: 'Own a full stake',
    icon: '🏭',
    done: (c) => c.topStake >= 5
  },
  {
    id: 'outfitter',
    name: 'Outfitter',
    detail: 'Fit 4 parts',
    icon: '⚙',
    done: (c) => c.stats.parts >= 4
  },
  {
    id: 'deep-space',
    name: 'Deep space',
    detail: 'Go 200 ly out',
    icon: '🚀',
    done: (c) => c.stats.farthest >= 200
  },
  {
    id: 'first-blood',
    name: 'First blood',
    detail: 'Win a space battle',
    icon: '⚔',
    done: (c) => c.stats.victories >= 1
  },
  {
    id: 'ace',
    name: 'Ace',
    detail: 'Win 10 space battles',
    icon: '🎖',
    done: (c) => c.stats.victories >= 10
  },
  {
    id: 'first-mate',
    name: 'First mate',
    detail: 'Hire a crew member',
    icon: '🧑‍🚀',
    done: (c) => c.crew.length >= 1
  },
  {
    id: 'full-crew',
    name: 'Full complement',
    detail: 'Fill all five crew roles',
    icon: '👥',
    done: (c) => c.crew.length >= 5
  },
  {
    id: 'veteran',
    name: 'Veteran officer',
    detail: 'Train a crew member to level 5',
    icon: '🏅',
    done: (c) => c.crew.some((level) => level >= 5)
  },
  {
    id: 'singularity',
    name: 'Event horizon',
    detail: 'Dive into a black hole',
    icon: '◉',
    done: (c) => c.stats.warps >= 1
  },
  {
    id: 'outpost',
    name: 'Homesteader',
    detail: 'Build a refinery outpost',
    icon: '⚒',
    done: (c) => c.outposts.length >= 1
  },
  {
    id: 'outposts-3',
    name: 'Industrialist',
    detail: 'Own 3 outposts',
    icon: '🏗',
    done: (c) => c.outposts.length >= 3
  },
  {
    id: 'outpost-max',
    name: 'Megastructure',
    detail: 'Build an outpost to level 5',
    icon: '🛰',
    done: (c) => c.outposts.some((level) => level >= 5)
  },
  {
    id: 'bounty-1',
    name: 'Dead or alive',
    detail: 'Claim a bounty',
    icon: '☠',
    done: (c) => c.stats.bounties >= 1
  },
  {
    id: 'bounty-5',
    name: 'Bounty hunter',
    detail: 'Claim 5 bounties',
    icon: '🎯',
    done: (c) => c.stats.bounties >= 5
  },
  {
    id: 'raid-1',
    name: 'Black flag',
    detail: 'Attack a merchant ship',
    icon: '🏴',
    done: (c) => c.stats.raids >= 1
  },
  {
    id: 'raid-10',
    name: 'Scourge of the lanes',
    detail: 'Attack 10 merchant ships',
    icon: '💀',
    done: (c) => c.stats.raids >= 10
  },
  {
    id: 'privateer',
    name: 'Privateer',
    detail: 'Raid a ship under a letter of marque',
    icon: '⚑',
    done: (c) => c.stats.privateering >= 1
  },
  {
    id: 'extortion',
    name: 'Your money or your life',
    detail: 'Take a purse without firing a shot',
    icon: '✋',
    done: (c) => c.stats.extortions >= 1
  },
  {
    id: 'friend',
    name: 'Good standing',
    detail: 'Become friendly with a faction',
    icon: '⚑',
    done: (c) => c.reputations.some((r) => r >= 15)
  },
  {
    id: 'ally',
    name: 'Sworn ally',
    detail: 'Become allied with a faction',
    icon: '🤝',
    done: (c) => c.reputations.some((r) => r >= 80)
  },
  {
    id: 'diplomat',
    name: 'Diplomat',
    detail: 'Be friendly with 3 factions at once',
    icon: '🕊',
    done: (c) => c.reputations.filter((r) => r >= 15).length >= 3
  },
  {
    id: 'rich',
    name: 'Deep pockets',
    detail: 'Hold 50,000 cr',
    icon: '🏦',
    done: (c) => c.credits >= 50_000
  },
  {
    id: 'first-contact',
    name: 'First contact',
    detail: 'Enter the space of 3 powers',
    icon: '⚑',
    done: (c) => c.contacts >= 3
  },
  {
    id: 'envoy',
    name: 'Envoy',
    detail: 'Enter the space of 8 powers',
    icon: '🌐',
    done: (c) => c.contacts >= 8
  }
];

/** The achievements newly earned, given those already unlocked. */
export const newAchievements = (
  unlocked: ReadonlySet<string>,
  context: AchievementContext
): Achievement[] => ACHIEVEMENTS.filter((a) => !unlocked.has(a.id) && a.done(context));

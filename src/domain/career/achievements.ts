import type { CareerStats } from './career';

/**
 * Achievements: one-off medals, each a distinct feat that the steady career tracks do not ask
 * for, so a session always has a few odd jobs within reach beside the main goals. Each pays
 * experience once. They are checked after every change, in order.
 */
export type AchievementContext = {
  stats: CareerStats;
  /** The current trade streak. */
  streak: number;
  /** Refinery stakes owned, and the highest level among them. */
  stakes: number;
  topStake: number;
  /** Credits on hand. */
  credits: number;
  /** Standing with every faction met, −100 to 100. */
  reputations: number[];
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
  xp: number;
  done: (context: AchievementContext) => boolean;
};

export const ACHIEVEMENTS: readonly Achievement[] = [
  {
    id: 'first-profit',
    name: 'Open for business',
    detail: 'Sell at a profit',
    icon: '◆',
    xp: 40,
    done: (c) => c.stats.bestSale > 0
  },
  {
    id: 'big-sale',
    name: 'Big score',
    detail: 'Make 500 cr on one sale',
    icon: '💰',
    xp: 150,
    done: (c) => c.stats.bestSale >= 500
  },
  {
    id: 'huge-sale',
    name: 'Market maker',
    detail: 'Make 5,000 cr on one sale',
    icon: '💎',
    xp: 600,
    done: (c) => c.stats.bestSale >= 5000
  },
  {
    id: 'streak-5',
    name: 'On fire',
    detail: 'Reach a 5-sale streak',
    icon: '🔥',
    xp: 200,
    done: (c) => c.streak >= 5
  },
  {
    id: 'courier',
    name: 'Courier',
    detail: 'Deliver 3 contracts',
    icon: '▣',
    xp: 150,
    done: (c) => c.stats.contracts >= 3
  },
  {
    id: 'rush',
    name: 'Against the clock',
    detail: 'Deliver a rush contract',
    icon: '⚡',
    xp: 200,
    done: (c) => c.stats.rushes >= 1
  },
  {
    id: 'survivor',
    name: 'Survivor',
    detail: 'Come through 5 encounters',
    icon: '🛡',
    xp: 200,
    done: (c) => c.stats.encounters >= 5
  },
  {
    id: 'investor',
    name: 'Investor',
    detail: 'Own stakes in 3 refineries',
    icon: '◈',
    xp: 300,
    done: (c) => c.stakes >= 3
  },
  {
    id: 'baron',
    name: 'Refinery baron',
    detail: 'Own a full stake',
    icon: '🏭',
    xp: 500,
    done: (c) => c.topStake >= 5
  },
  {
    id: 'anomaly-3',
    name: 'Anomaly hunter',
    detail: 'Find 3 anomalies',
    icon: '✺',
    xp: 300,
    done: (c) => c.stats.anomalies >= 3
  },
  {
    id: 'outfitter',
    name: 'Outfitter',
    detail: 'Fit 4 parts',
    icon: '⚙',
    xp: 250,
    done: (c) => c.stats.parts >= 4
  },
  {
    id: 'deep-space',
    name: 'Deep space',
    detail: 'Go 200 ly out',
    icon: '🚀',
    xp: 400,
    done: (c) => c.stats.farthest >= 200
  },
  {
    id: 'first-blood',
    name: 'First blood',
    detail: 'Win a space battle',
    icon: '⚔',
    xp: 150,
    done: (c) => c.stats.victories >= 1
  },
  {
    id: 'ace',
    name: 'Ace',
    detail: 'Win 10 space battles',
    icon: '🎖',
    xp: 700,
    done: (c) => c.stats.victories >= 10
  },
  {
    id: 'first-mate',
    name: 'First mate',
    detail: 'Hire a crew member',
    icon: '🧑‍🚀',
    xp: 100,
    done: (c) => c.crew.length >= 1
  },
  {
    id: 'full-crew',
    name: 'Full complement',
    detail: 'Fill all five crew roles',
    icon: '👥',
    xp: 500,
    done: (c) => c.crew.length >= 5
  },
  {
    id: 'veteran',
    name: 'Veteran officer',
    detail: 'Train a crew member to level 5',
    icon: '🏅',
    xp: 600,
    done: (c) => c.crew.some((level) => level >= 5)
  },
  {
    id: 'singularity',
    name: 'Event horizon',
    detail: 'Dive into a black hole',
    icon: '◉',
    xp: 300,
    done: (c) => c.stats.warps >= 1
  },
  {
    id: 'outpost',
    name: 'Homesteader',
    detail: 'Build a refinery outpost',
    icon: '⚒',
    xp: 200,
    done: (c) => c.outposts.length >= 1
  },
  {
    id: 'outposts-3',
    name: 'Industrialist',
    detail: 'Own 3 outposts',
    icon: '🏗',
    xp: 500,
    done: (c) => c.outposts.length >= 3
  },
  {
    id: 'outpost-max',
    name: 'Megastructure',
    detail: 'Build an outpost to level 5',
    icon: '🛰',
    xp: 700,
    done: (c) => c.outposts.some((level) => level >= 5)
  },
  {
    id: 'bounty-1',
    name: 'Dead or alive',
    detail: 'Claim a bounty',
    icon: '☠',
    xp: 250,
    done: (c) => c.stats.bounties >= 1
  },
  {
    id: 'bounty-5',
    name: 'Bounty hunter',
    detail: 'Claim 5 bounties',
    icon: '🎯',
    xp: 800,
    done: (c) => c.stats.bounties >= 5
  },
  {
    id: 'friend',
    name: 'Good standing',
    detail: 'Become friendly with a faction',
    icon: '⚑',
    xp: 150,
    done: (c) => c.reputations.some((r) => r >= 15)
  },
  {
    id: 'ally',
    name: 'Sworn ally',
    detail: 'Become allied with a faction',
    icon: '🤝',
    xp: 600,
    done: (c) => c.reputations.some((r) => r >= 80)
  },
  {
    id: 'diplomat',
    name: 'Diplomat',
    detail: 'Be friendly with 3 factions at once',
    icon: '🕊',
    xp: 500,
    done: (c) => c.reputations.filter((r) => r >= 15).length >= 3
  },
  {
    id: 'rich',
    name: 'Deep pockets',
    detail: 'Hold 50,000 cr',
    icon: '🏦',
    xp: 500,
    done: (c) => c.credits >= 50_000
  }
];

/** The achievements newly earned, given those already unlocked. */
export const newAchievements = (
  unlocked: ReadonlySet<string>,
  context: AchievementContext
): Achievement[] => ACHIEVEMENTS.filter((a) => !unlocked.has(a.id) && a.done(context));

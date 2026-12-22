/**
 * The captain's career: lifetime stats, three goal tracks and a rank.
 *
 * Goals nest. Every sale, jump and purchase moves a stat (micro loop); each track's next goal is
 * a few of those away (session loop) and pays credits and experience the moment it is reached,
 * at once revealing the next, larger goal of that track; experience climbs the ranks (macro
 * loop), and each rank raises what every sale pays. The three tracks run on staggered horizons,
 * so one is nearly always about to complete.
 */

export type CareerStats = {
  /** Lifetime trading profit: what sales paid above what the gas cost. */
  profit: number;
  /** Sales made. */
  sales: number;
  /** Distinct systems visited, the start included. */
  visited: number;
  /** Farthest the ship has been from the start, in light years. */
  farthest: number;
  /** Ship parts bought. */
  parts: number;
  /** Delivery contracts fulfilled. */
  contracts: number;
  /** Best profit from a single sale. */
  bestSale: number;
  /** Anomalies found. */
  anomalies: number;
  /** Rush contracts delivered. */
  rushes: number;
  /** Encounters come through without needing a rescue. */
  encounters: number;
  /** Battles won (foes destroyed or routed). */
  victories: number;
  /** Dives into black holes. */
  warps: number;
  /** Bounties claimed. */
  bounties: number;
};

export const TRACK_IDS = ['trade', 'explore', 'frontier'] as const;
export type TrackId = (typeof TRACK_IDS)[number];

export type Career = {
  stats: CareerStats;
  /** Experience: climbs the ranks. */
  xp: number;
  /** Goals completed on each track; the next goal is the one at this index. */
  levels: Record<TrackId, number>;
};

/** Rounds to two significant figures, so goals read as round numbers. */
export function roundNice(value: number): number {
  if (value < 10) return Math.round(value);
  const magnitude = 10 ** (Math.floor(Math.log10(value)) - 1);
  return Math.round(value / magnitude) * magnitude;
}

type Track = {
  id: TrackId;
  name: string;
  icon: string;
  /** The stat the track counts. */
  stat: keyof CareerStats;
  /** What reaching the goal at `level` requires. */
  target: (level: number) => number;
  /** Credits paid on reaching the goal at `level`. */
  reward: (level: number) => number;
  /** How the goal reads, e.g. "Earn 400 cr profit". */
  describe: (target: number) => string;
  unit: string;
};

export const TRACKS: Record<TrackId, Track> = {
  trade: {
    id: 'trade',
    name: 'Trade',
    icon: '◆',
    stat: 'profit',
    target: (level) => roundNice(150 * 2.4 ** level),
    reward: (level) => roundNice(40 * 2.4 ** level),
    describe: (target) => `Earn ${target.toLocaleString('en-US')} cr profit`,
    unit: 'cr'
  },
  explore: {
    id: 'explore',
    name: 'Explore',
    icon: '✦',
    stat: 'visited',
    // 3, 5, 8, 12, 17, 23 … systems: each goal needs one more new system than the last.
    target: (level) => 3 + (level * (level + 3)) / 2,
    reward: (level) => roundNice(120 * 1.8 ** level),
    describe: (target) => `Visit ${target} systems`,
    unit: 'systems'
  },
  frontier: {
    id: 'frontier',
    name: 'Frontier',
    icon: '➶',
    stat: 'farthest',
    target: (level) => roundNice(40 * 1.45 ** level),
    reward: (level) => roundNice(150 * 2 ** level),
    describe: (target) => `Go ${target} ly out`,
    unit: 'ly'
  }
};

export type Rank = { index: number; title: string; xp: number };

const RANK_TITLES = [
  'Drifter',
  'Hauler',
  'Runner',
  'Trader',
  'Merchant',
  'Broker',
  'Factor',
  'Magnate',
  'Tycoon',
  'Baron',
  'Mogul',
  'Star Lord'
];

/** Experience each rank needs: the first rank is free, each needs about 2.5× the last. */
export const RANKS: readonly Rank[] = RANK_TITLES.map((title, index) => ({
  index,
  title,
  xp: index === 0 ? 0 : roundNice(250 * 2.5 ** (index - 1))
}));

/** Each rank adds this much to what every sale pays. */
export const SALE_BONUS_PER_RANK = 0.02;
/** Experience for setting foot in a system for the first time. */
export const NEW_SYSTEM_XP = 60;

export function rankFor(xp: number): Rank {
  let rank = RANKS[0]!;
  for (const r of RANKS) if (xp >= r.xp) rank = r;
  return rank;
}

/** The rank after `rank`, or null at the top. */
export const nextRank = (rank: Rank): Rank | null => RANKS[rank.index + 1] ?? null;

/** What sales pay on top of the market price at a rank. */
export const saleBonus = (rank: Rank): number => rank.index * SALE_BONUS_PER_RANK;

export function newCareer(): Career {
  return {
    stats: {
      profit: 0,
      sales: 0,
      visited: 1,
      farthest: 0,
      parts: 0,
      contracts: 0,
      bestSale: 0,
      anomalies: 0,
      rushes: 0,
      encounters: 0,
      victories: 0,
      warps: 0,
      bounties: 0
    },
    xp: 0,
    levels: { trade: 0, explore: 0, frontier: 0 }
  };
}

/** A track's next goal and how far along it the captain is. */
export type Goal = {
  track: TrackId;
  level: number;
  title: string;
  icon: string;
  target: number;
  progress: number;
  /** 0 to 1. */
  fraction: number;
  reward: number;
  unit: string;
};

export function currentGoal(career: Career, id: TrackId): Goal {
  const track = TRACKS[id];
  const level = career.levels[id];
  const target = track.target(level);
  // Each goal's bar starts where the previous goal ended, so it never opens nearly full.
  const floor = level === 0 ? (id === 'explore' ? 1 : 0) : track.target(level - 1);
  const value = career.stats[track.stat];
  return {
    track: id,
    level,
    title: track.describe(target),
    icon: track.icon,
    target,
    progress: Math.floor(Math.min(value, target)),
    fraction: Math.max(0, Math.min(1, (value - floor) / (target - floor))),
    reward: track.reward(level),
    unit: track.unit
  };
}

export type CareerEvent =
  { kind: 'goal'; goal: Goal } | { kind: 'rank'; rank: Rank; bonus: number; perk: string | null };

/** What happened along the way: experience earned outside goals and stats moved. */
export type CareerProgress = {
  /** Added to the stats; `farthest` and `bestSale` keep the larger value instead. */
  stats?: Partial<CareerStats>;
  xp?: number;
};

/**
 * Applies progress, then completes every goal it reached, in turn, and notes any rank gained.
 * Returns the new career, the credits its goals pay and the events to celebrate.
 */
export function advanceCareer(
  career: Career,
  progress: CareerProgress
): { career: Career; credits: number; events: CareerEvent[] } {
  const stats = { ...career.stats };
  for (const [key, value] of Object.entries(progress.stats ?? {}) as [
    keyof CareerStats,
    number
  ][]) {
    stats[key] =
      key === 'farthest' || key === 'bestSale' ? Math.max(stats[key], value) : stats[key] + value;
  }
  let next: Career = { stats, xp: career.xp + (progress.xp ?? 0), levels: { ...career.levels } };
  const events: CareerEvent[] = [];
  let credits = 0;
  for (const id of TRACK_IDS) {
    for (;;) {
      const goal = currentGoal(next, id);
      if (stats[TRACKS[id].stat] < goal.target) break;
      events.push({ kind: 'goal', goal: { ...goal, progress: goal.target, fraction: 1 } });
      credits += goal.reward;
      next = {
        ...next,
        xp: next.xp + goal.reward,
        levels: { ...next.levels, [id]: goal.level + 1 }
      };
    }
  }
  const before = rankFor(career.xp);
  const after = rankFor(next.xp);
  for (let i = before.index + 1; i <= after.index; i++) {
    const rank = RANKS[i]!;
    events.push({ kind: 'rank', rank, bonus: saleBonus(rank), perk: RANK_PERKS[i] ?? null });
  }
  return { career: next, credits, events };
}

/** What each rank unlocks beyond its sale bonus, by rank index. */
export const RANK_PERKS: Readonly<Record<number, string>> = {
  2: 'Run 4 contracts at once',
  3: 'Contracts pay +15%',
  4: 'Pirates: +10% escape chance',
  5: 'Track 3 market booms',
  6: 'Run 5 contracts at once',
  7: 'Contracts pay +30%',
  8: 'Pirates: +20% escape chance'
};

/** Contracts that may run at once at a rank. */
export const contractSlots = (rank: Rank): number =>
  3 + (rank.index >= 2 ? 1 : 0) + (rank.index >= 6 ? 1 : 0);
/** What contracts pay on top of their posted reward at a rank. */
export const contractBonus = (rank: Rank): number =>
  rank.index >= 7 ? 0.3 : rank.index >= 3 ? 0.15 : 0;
/** What a rank adds to the chance of outrunning pirates. */
export const escapeBonus = (rank: Rank): number =>
  rank.index >= 8 ? 0.2 : rank.index >= 4 ? 0.1 : 0;
/** Market booms tracked at once at a rank. */
export const boomSlots = (rank: Rank): number => (rank.index >= 5 ? 3 : 2);

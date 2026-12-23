import { roundTo } from '../../core/math';
import { createRandom, hashSeed } from '../../core/random';

/**
 * The crew: officers hired at settlements, one per role. Each boosts what their role touches and
 * learns from it: a trader from profitable sales, a gunner from battles, a pilot from jumps and
 * escapes, an engineer from damage weathered, a scout from new systems (micro loop). Experience
 * raises their level, and with it their bonus and their wage (session loop); a full roster of
 * veterans is a long-term goal (macro loop). Wages are paid on every jump: a crew member the
 * captain cannot pay walks off.
 */
export const ROLE_IDS = ['pilot', 'gunner', 'engineer', 'trader', 'scout'] as const;
export type RoleId = (typeof ROLE_IDS)[number];

export type CrewMember = {
  id: string;
  name: string;
  role: RoleId;
  level: number;
  xp: number;
  /** Avatar hue, 0–360. */
  hue: number;
};

/** A recruit on offer at a settlement, with the fee for signing on. */
export type Recruit = CrewMember & { fee: number };

export const MAX_LEVEL = 5;

export const ROLES: Record<RoleId, { name: string; icon: string; learns: string }> = {
  pilot: { name: 'Pilot', icon: '✈', learns: 'learns from jumps and escapes' },
  gunner: { name: 'Gunner', icon: '✹', learns: 'learns from battles' },
  engineer: { name: 'Engineer', icon: '🔧', learns: 'learns from damage weathered' },
  trader: { name: 'Trader', icon: '◆', learns: 'learns from profitable sales' },
  scout: { name: 'Scout', icon: '✦', learns: 'learns from new systems' }
};

/** Experience needed to reach each level from the one below (index = current level). */
const LEVEL_XP = [0, 100, 250, 550, 1100];

export const xpToNext = (member: CrewMember): number | null =>
  member.level >= MAX_LEVEL ? null : LEVEL_XP[member.level]!;

/** What a crew of these members adds, all roles together. */
export type CrewBonus = {
  /** Added to import sale prices. */
  saleBonus: number;
  /** Added to battle attack. */
  attack: number;
  /** Added to battle shields. */
  shield: number;
  /** Hull patched after each jump. */
  repair: number;
  /** Added to escape chances, and to dodging in battle (half). */
  escape: number;
  /** Added to the credits of salvage caches found. */
  explore: number;
};

const levelOf = (crew: readonly CrewMember[], role: RoleId) =>
  crew.find((m) => m.role === role)?.level ?? 0;

export function crewBonus(crew: readonly CrewMember[]): CrewBonus {
  return {
    saleBonus: 0.02 * levelOf(crew, 'trader'),
    attack: 3 * levelOf(crew, 'gunner'),
    shield: 6 * levelOf(crew, 'engineer'),
    repair: 3 * levelOf(crew, 'engineer'),
    escape: 0.04 * levelOf(crew, 'pilot'),
    explore: 0.2 * levelOf(crew, 'scout')
  };
}

/** What a member's role does at their level, in words. */
export function roleEffect(role: RoleId, level: number): string {
  const one = crewBonus([{ id: '', name: '', role, level, xp: 0, hue: 0 }]);
  switch (role) {
    case 'pilot':
      return `+${Math.round(one.escape * 100)}% escape, +${Math.round(one.escape * 50)}% dodge`;
    case 'gunner':
      return `+${one.attack} attack`;
    case 'engineer':
      return `+${one.shield} shield, +${one.repair} hull per jump`;
    case 'trader':
      return `Sales +${Math.round(one.saleBonus * 100)}%`;
    case 'scout':
      return `+${Math.round(one.explore * 100)}% salvage credits`;
  }
}

/** Wage per jump: grows with level. */
export const wageOf = (member: CrewMember): number => 6 + 8 * member.level;

export const totalWages = (crew: readonly CrewMember[]): number =>
  crew.reduce((sum, m) => sum + wageOf(m), 0);

const FIRST = ['Mira', 'Tavi', 'Oren', 'Kesh', 'Ilsa', 'Juno', 'Rook', 'Sable', 'Nyx', 'Dax'];
const LAST = ['Vance', 'Okoro', 'Lind', 'Marr', 'Quell', 'Sato', 'Reyes', 'Thorne', 'Abara'];

/**
 * The recruits waiting at a settlement on this visit: none to two, for different roles, better
 * at higher tech levels. Fixed by the station and the visit.
 */
export function recruitsAt(
  seed: number,
  stationId: string,
  visit: number,
  techLevel: number
): Recruit[] {
  const random = createRandom(hashSeed(seed, 'crew', stationId, visit));
  const count = random.chance(0.35) ? 0 : random.chance(0.6) ? 1 : 2;
  const roles = [...ROLE_IDS];
  const recruits: Recruit[] = [];
  for (let i = 0; i < count; i++) {
    const role = roles.splice(random.int(0, roles.length - 1), 1)[0]!;
    const level = Math.max(1, Math.min(MAX_LEVEL, techLevel - 1 + random.int(-1, 1)));
    recruits.push({
      id: `${stationId}:${visit}:${i}`,
      name: `${random.pick(FIRST)} ${random.pick(LAST)}`,
      role,
      level,
      xp: 0,
      hue: random.int(0, 359),
      fee: roundTo(150 * 2.2 ** (level - 1) * random.range(0.8, 1.2), 10)
    });
  }
  return recruits;
}

/**
 * Adds experience to every member of `role`; returns the crew and whoever levelled up. Excess
 * experience carries over; the top level stops it.
 */
export function trainCrew(
  crew: readonly CrewMember[],
  role: RoleId,
  xp: number
): { crew: CrewMember[]; promoted: CrewMember[] } {
  const promoted: CrewMember[] = [];
  const next = crew.map((member) => {
    if (member.role !== role || xp <= 0 || member.level >= MAX_LEVEL) return member;
    let { level, xp: have } = member;
    have += Math.round(xp);
    while (level < MAX_LEVEL && have >= LEVEL_XP[level]!) {
      have -= LEVEL_XP[level]!;
      level++;
    }
    const after = { ...member, level, xp: level >= MAX_LEVEL ? 0 : have };
    if (level > member.level) promoted.push(after);
    return after;
  });
  return { crew: next, promoted };
}

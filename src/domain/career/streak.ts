/**
 * The trade streak: the first profitable sale (or delivery) in each system adds one to it, and
 * every sale it counts raises what further sales pay. It cools by one jump on each arrival and
 * breaks when `STREAK_HEAT` jumps pass without a profitable sale, so it rewards keeping cargo
 * moving: buy here, sell at the next stop, never fly empty for long.
 */
export type Streak = {
  count: number;
  /** Jumps left before the streak breaks; refilled by each counted sale. */
  heat: number;
  /** The system whose sale was last counted: a system counts once per visit. */
  lastSystemId: string | null;
};

export const STREAK_HEAT = 3;
export const STREAK_BONUS_PER_STEP = 0.04;
export const MAX_STREAK_STEPS = 10;

export const newStreak = (): Streak => ({ count: 0, heat: 0, lastSystemId: null });

/** What the streak adds to sale prices, e.g. 0.12 for a streak of 3. */
export const streakBonus = (streak: Streak): number =>
  Math.min(streak.count, MAX_STREAK_STEPS) * STREAK_BONUS_PER_STEP;

/** A profitable sale in `systemId`: counts if this visit has not counted one yet. */
export function streakOnSale(streak: Streak, systemId: string): { streak: Streak; grew: boolean } {
  if (streak.lastSystemId === systemId)
    return { streak: { ...streak, heat: STREAK_HEAT }, grew: false };
  return {
    streak: { count: streak.count + 1, heat: STREAK_HEAT, lastSystemId: systemId },
    grew: true
  };
}

/** An arrival: the streak cools, and breaks once cold. A new visit may count again. */
export function streakOnArrival(streak: Streak): { streak: Streak; broke: number } {
  if (streak.count === 0) return { streak: newStreak(), broke: 0 };
  const heat = streak.heat - 1;
  if (heat <= 0) return { streak: newStreak(), broke: streak.count };
  return { streak: { ...streak, heat, lastSystemId: null }, broke: 0 };
}

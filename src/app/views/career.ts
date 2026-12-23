import { currentGoal, TRACK_IDS, type CareerStats, type Goal } from '../../domain/career/career';
import { ACHIEVEMENTS } from '../../domain/career/achievements';
import { CONTRACT_SLOTS } from '../../domain/trade/contracts';
import type { GameState } from '../state';

export type CareerView = {
  /** Contracts that may run at once. */
  contractSlots: number;
  /** The goal under way on each track. */
  goals: Goal[];
  stats: CareerStats;
};

export type AchievementView = {
  id: string;
  name: string;
  detail: string;
  icon: string;
  done: boolean;
};

export const careerView = (state: GameState): CareerView => ({
  contractSlots: CONTRACT_SLOTS,
  goals: TRACK_IDS.map((id) => currentGoal(state.career, id)),
  stats: state.career.stats
});

/** Every achievement, earned or not, in order. */
export const achievementsView = (state: GameState): AchievementView[] =>
  ACHIEVEMENTS.map(({ id, name, detail, icon }) => ({
    id,
    name,
    detail,
    icon,
    done: state.achievements.has(id)
  }));

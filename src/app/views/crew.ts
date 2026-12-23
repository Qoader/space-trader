import {
  roleEffect,
  ROLES,
  wageOf,
  xpToNext,
  type CrewMember,
  type Recruit
} from '../../domain/crew/crew';
import type { DockedAt, GameState } from '../state';

/** A crew member as the UI shows them. */
export type CrewView = CrewMember & {
  roleName: string;
  icon: string;
  effect: string;
  learns: string;
  wage: number;
  /** Experience the next level needs, or null at the top. */
  next: number | null;
};

/** A recruit waiting at a settlement, with their fee and the officer they would replace. */
export type RecruitView = CrewView & { fee: number; replaces: string | null };

export const crewView = (member: CrewMember): CrewView => ({
  ...member,
  roleName: ROLES[member.role].name,
  icon: ROLES[member.role].icon,
  effect: roleEffect(member.role, member.level),
  learns: ROLES[member.role].learns,
  wage: wageOf(member),
  next: xpToNext(member)
});

/** Officers aboard, by role order. */
export const crewAboard = (state: GameState): CrewView[] =>
  [...state.crew].sort((a, b) => a.role.localeCompare(b.role)).map(crewView);

/** Recruits waiting where the ship is docked (settlements only). */
export const recruitsHere = (state: GameState, docked: DockedAt | null): RecruitView[] =>
  (docked ? (state.recruits[docked.planet.id] ?? []) : []).map((r: Recruit) => ({
    ...crewView(r),
    fee: r.fee,
    replaces: state.crew.find((m) => m.role === r.role)?.name ?? null
  }));

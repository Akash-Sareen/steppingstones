import type { ExerciseId, ExerciseInfo, SetRow } from '../types'
import { EXERCISE_IDS } from '../types'

export const DAY_CAP = 100

export function pointsFor(info: ExerciseInfo | undefined, value: number): number {
  return info ? (value / info.per_units) * info.points : 0
}

export function totalsFor(sets: SetRow[]): Partial<Record<ExerciseId, number>> {
  const t: Partial<Record<ExerciseId, number>> = {}
  for (const s of sets) t[s.exercise] = (t[s.exercise] ?? 0) + s.value
  return t
}

/** Points for one day: the sum across exercises, capped at 100. */
export function dayPoints(sets: SetRow[], weights: ExerciseInfo[]): number {
  const t = totalsFor(sets)
  let sum = 0
  for (const id of EXERCISE_IDS) sum += pointsFor(weights.find((w) => w.id === id), t[id] ?? 0)
  return Math.round(Math.min(DAY_CAP, sum) * 10) / 10
}

/** The exercise that earned the most points: it picks the stone. */
export function topExercise(sets: SetRow[], weights: ExerciseInfo[]): ExerciseId | null {
  const t = totalsFor(sets)
  let best: ExerciseId | null = null, bp = 0
  for (const id of EXERCISE_IDS) {
    const p = pointsFor(weights.find((w) => w.id === id), t[id] ?? 0)
    if (p > bp) { bp = p; best = id }
  }
  return best
}

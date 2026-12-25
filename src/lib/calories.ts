// An estimate, not a measurement, and there is no single standard. Resting energy is Mifflin-St Jeor,
// a normal day multiplies it, and each workout adds only what it burns above resting.
import type { Activity, BodySettings, ExerciseId, Weight } from '../types'

export const ACTIVITY: Record<Activity, { name: string; factor: number }> = {
  sitting: { name: 'Sitting', factor: 1.4 },
  feet: { name: 'On my feet', factor: 1.6 },
  hard: { name: 'Hard work', factor: 1.8 },
}
const WALK_KCAL_PER_KG_KM = 0.56
const MET = { pushups: 3.8, squats: 3.0, plank: 2.8 }
const SECONDS_PER_REP = 3
export const ADULT = 18

export interface Ready { kg: number; cm: number; age: number; sex: 'female' | 'male'; activity: Activity }

/** Everything the estimate needs, or the list of what is still missing. */
export function calorieInputs(s: BodySettings, weights: Weight[], year: number): { ready: Ready | null; missing: string[] } {
  const kg = weights.at(-1)?.kg
  const age = s.birth_year ? year - s.birth_year : null
  const missing = [
    s.height_cm ? '' : 'height', kg ? '' : 'weight', age === null || age < ADULT ? 'year of birth' : '', s.sex ? '' : 'sex',
  ].filter(Boolean)
  if (missing.length) return { ready: null, missing }
  return { ready: { kg: kg!, cm: s.height_cm!, age: age!, sex: s.sex!, activity: s.activity }, missing }
}

/** `done` holds the day's totals in stored units: km, reps, seconds. `dayDone` runs from 0 to 1. */
export function estimate(r: Ready, done: Partial<Record<ExerciseId, number>>, dayDone: number) {
  const rest = 10 * r.kg + 6.25 * r.cm - 5 * r.age + (r.sex === 'male' ? 5 : -161)
  const day = rest * ACTIVITY[r.activity].factor
  const burn: Record<ExerciseId, (v: number) => number> = {
    walk: (km) => WALK_KCAL_PER_KG_KM * r.kg * km,
    pushups: (n) => ((MET.pushups - 1) * r.kg * n * SECONDS_PER_REP) / 3600,
    plank: (s) => ((MET.plank - 1) * r.kg * s) / 3600,
    squats: (n) => ((MET.squats - 1) * r.kg * n * SECONDS_PER_REP) / 3600,
  }
  const parts = (['walk', 'pushups', 'plank', 'squats'] as ExerciseId[])
    .filter((id) => done[id]).map((id) => ({ id, kcal: burn[id](done[id]!) }))
  const work = parts.reduce((a, p) => a + p.kcal, 0)
  return { parts, living: day * dayDone, soFar: day * dayDone + work, byMidnight: day + work }
}

export const roundKcal = (n: number) => (Math.round(n / 10) * 10).toLocaleString('en-GB')

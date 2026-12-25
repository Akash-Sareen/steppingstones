// Walking is always stored in km, weight in kg and height in cm. These only change how they are typed and shown.
import type { Body, BodySettings, HeightUnitId, WalkUnitId, WeightUnitId } from '../types'

export const KM_PER_MILE = 1.609344
const STEP_LENGTH_PER_HEIGHT = 0.414 // a rough rule, which is why people can set their own steps per km
const TYPICAL_HEIGHT_CM = 170

export const emptyBody = (): Body => ({
  settings: {
    walk_unit: 'km', weight_unit: 'kg', height_unit: 'cm', height_cm: null, steps_per_km: null,
    calories_on: false, birth_year: null, sex: null, activity: 'sitting',
  },
  weights: [],
})

export const stepsFromHeight = (cm: number | null) => Math.round(100000 / ((cm ?? TYPICAL_HEIGHT_CM) * STEP_LENGTH_PER_HEIGHT))

export const WALK_UNITS: Record<WalkUnitId, { name: string; long: string; inc: number; def: number }> = {
  km: { name: 'km', long: 'km', inc: 0.1, def: 2 },
  mi: { name: 'Miles', long: 'miles', inc: 0.1, def: 1.5 },
  steps: { name: 'Steps', long: 'steps', inc: 100, def: 3000 },
}

export interface WalkUnit { unit: WalkUnitId; per: number /** how many of this unit make 1 km */ }

export function walkUnit(s: BodySettings): WalkUnit {
  const per = s.walk_unit === 'mi' ? 1 / KM_PER_MILE : s.walk_unit === 'steps' ? s.steps_per_km ?? stepsFromHeight(s.height_cm) : 1
  return { unit: s.walk_unit, per }
}

/** A stored distance as the number this person types and reads. */
export function shownNumber(km: number, w: WalkUnit): number {
  return w.unit === 'steps' ? Math.round((km * w.per) / 10) * 10 : +(km * w.per).toFixed(1)
}

/** What was typed, back to km. */
export const toKm = (shown: number, w: WalkUnit) => Math.round((shown / w.per) * 1000) / 1000

export function walkText(km: number, w: WalkUnit): string {
  const n = shownNumber(km, w)
  return w.unit === 'steps' ? `${n.toLocaleString('en-GB')} steps` : `${n} ${w.unit}`
}

const LB_PER_KG = 2.20462262

export const WEIGHT_UNITS: Record<WeightUnitId, { name: string; long: string; inc: number }> = {
  kg: { name: 'kg', long: 'kg', inc: 0.1 },
  lb: { name: 'lb', long: 'pounds', inc: 0.2 },
  st: { name: 'st lb', long: 'pounds', inc: 0.2 },
}

/** The number that is typed and charted: kg, or pounds for both lb and stone. */
export const weightNumber = (kg: number, u: WeightUnitId) => (u === 'kg' ? kg : kg * LB_PER_KG)
export const toKg = (n: number, u: WeightUnitId) => (u === 'kg' ? n : n / LB_PER_KG)

export function weightText(kg: number, u: WeightUnitId): string {
  if (u === 'st') {
    const lb = Math.round(kg * LB_PER_KG)
    return `${Math.floor(lb / 14)} st ${lb % 14} lb`
  }
  return `${weightNumber(kg, u).toFixed(1)} ${u}`
}

/** A change in weight. Small changes read better in pounds than in stone. */
export const changeText = (kg: number, u: WeightUnitId) => `${weightNumber(kg, u).toFixed(1)} ${u === 'kg' ? 'kg' : 'lb'}`

export function heightText(cm: number, u: HeightUnitId): string {
  if (u === 'cm') return `${Math.round(cm)} cm`
  const inches = Math.round(cm / 2.54)
  return `${Math.floor(inches / 12)} ft ${inches % 12} in`
}

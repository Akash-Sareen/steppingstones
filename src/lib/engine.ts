// The streak and gem rules, in TypeScript. The real rules live in Postgres
// (supabase/migrations/0002_rules.sql). This copy runs the demo mode and is
// tested against the same worked week as the SQL, so the two stay in step.
import type { DayResult, ExerciseInfo, SetRow } from '../types'
import { addDays, dayCutoff, localDate, mondayOf } from './dates'
import { dayPoints, topExercise } from './scoring'

export const GEM_CAP = 4

export interface LedgerRow {
  change: number
  reason: 'signup' | 'weekly' | 'pause' | 'auto' | 'refund'
  earned_on: string
  covers_date?: string
  week_start?: string
}

export interface EngineState {
  tz: string
  joined_on: string
  auto_protect: boolean
  sets: SetRow[]
  days: DayResult[]
  ledger: LedgerRow[]
  pauses: string[]
}

const hasSets = (s: EngineState, d: string) => s.sets.some((x) => x.local_date === d)

export const balance = (s: EngineState) => s.ledger.reduce((a, r) => a + r.change, 0)

/** Gems that may cover day d. A gem cannot cover a day before it was earned. */
export const usable = (s: EngineState, d: string) =>
  s.ledger.reduce((a, r) => a + (r.change < 0 || r.earned_on <= d ? r.change : 0), 0)

/** Gems that come back because the user logged on a day they had paused. */
export const refundable = (s: EngineState) => s.pauses.filter((d) => hasSets(s, d)).length

export const today = (s: EngineState, now: number) => localDate(now, s.tz)

export function dayIsOpen(s: EngineState, d: string, now: number): boolean {
  const t = today(s, now)
  return d === t || (d === addDays(t, -1) && dayCutoff(d, s.tz) > now)
}

function push(s: EngineState, r: LedgerRow) {
  const bal = balance(s) + r.change
  if (bal < 0 || bal > GEM_CAP) throw new Error('gem balance must stay between 0 and 4')
  s.ledger.push(r)
}

export function grantWeekly(s: EngineState, now: number) {
  const ws = mondayOf(today(s, now))
  if (s.ledger.some((r) => r.week_start === ws)) return
  push(s, { change: balance(s) < GEM_CAP ? 1 : 0, reason: 'weekly', earned_on: ws, week_start: ws })
}

export function signUp(s: EngineState, now: number) {
  const d = today(s, now)
  s.joined_on = d
  push(s, { change: 1, reason: 'signup', earned_on: d, week_start: mondayOf(d) })
}

/** Settles every day whose noon cut-off has passed. Safe to run any number of times. */
export function settle(s: EngineState, weights: ExerciseInfo[], now: number): number {
  let n = 0
  const last = s.days.length ? s.days[s.days.length - 1].date : null
  let d = last ? addDays(last, 1) : s.joined_on
  while (dayCutoff(d, s.tz) <= now) {
    const prev = s.days.find((x) => x.date === addDays(d, -1))?.streak_after ?? 0
    const sets = s.sets.filter((x) => x.local_date === d)
    const paused = s.pauses.includes(d)
    if (sets.length) {
      if (paused) {
        push(s, { change: balance(s) < GEM_CAP ? 1 : 0, reason: 'refund', earned_on: d, covers_date: d })
        s.pauses = s.pauses.filter((x) => x !== d)
      }
      s.days.push({ date: d, status: 'logged', streak_after: prev + 1, points: dayPoints(sets, weights), top: topExercise(sets, weights) })
    } else if (paused) {
      s.pauses = s.pauses.filter((x) => x !== d)
      s.days.push({ date: d, status: 'gem', gem_kind: 'pause', streak_after: prev, points: 0, top: null })
    } else if (s.auto_protect && usable(s, d) >= 1) {
      push(s, { change: -1, reason: 'auto', earned_on: d, covers_date: d })
      s.days.push({ date: d, status: 'gem', gem_kind: 'auto', streak_after: prev, points: 0, top: null })
    } else {
      s.days.push({ date: d, status: 'missed', streak_after: 0, points: 0, top: null })
    }
    n++
    d = addDays(d, 1)
  }
  return n
}

/** The streak right now: settled streak plus open days. Writes nothing. */
export function streakNow(s: EngineState, now: number): number {
  const t = today(s, now)
  const last = s.days.length ? s.days[s.days.length - 1] : null
  let streak = last?.streak_after ?? 0
  let d = last ? addDays(last.date, 1) : s.joined_on
  while (d <= t) {
    if (hasSets(s, d)) streak++
    else if (s.pauses.includes(d)) { /* holds */ }
    else if (d === t || dayCutoff(d, s.tz) > now) { /* still open */ }
    else if (s.auto_protect && usable(s, d) >= 1) { /* a gem covers it */ }
    else streak = 0
    d = addDays(d, 1)
  }
  return streak
}

export function planPause(s: EngineState, date: string, now: number) {
  const t = today(s, now)
  if (date < t || date > addDays(t, 7)) throw new Error('Pick today or any of the next 7 days')
  if (s.pauses.includes(date)) return
  if (hasSets(s, date)) throw new Error('You already logged that day')
  if (usable(s, date) < 1) throw new Error('No gem available for that day')
  push(s, { change: -1, reason: 'pause', earned_on: date, covers_date: date })
  s.pauses.push(date)
  s.pauses.sort()
}

export function cancelPause(s: EngineState, date: string, now: number) {
  if (date < today(s, now)) throw new Error('That day has passed')
  if (!s.pauses.includes(date)) return
  s.pauses = s.pauses.filter((d) => d !== date)
  push(s, { change: 1, reason: 'refund', earned_on: date, covers_date: date })
}

import { describe, it, expect } from 'vitest'
import { balance, cancelPause, EngineState, grantWeekly, planPause, refundable, settle, streakNow } from '../src/lib/engine'
import type { ExerciseInfo, SetRow } from '../src/types'

const W: ExerciseInfo[] = [
  { id: 'walk', name: 'Walking', unit: 'km', points: 10, per_units: 1, max_per_day: 60 },
  { id: 'pushups', name: 'Push-ups', unit: 'reps', points: 0.5, per_units: 1, max_per_day: 1000 },
  { id: 'plank', name: 'Plank', unit: 'sec', points: 5, per_units: 60, max_per_day: 3600 },
  { id: 'squats', name: 'Squats', unit: 'reps', points: 0.4, per_units: 1, max_per_day: 1000 },
]
const at = (s: string) => Date.parse(s)
let n = 0
const set = (exercise: SetRow['exercise'], value: number, local_date: string): SetRow => ({
  id: 's' + n++, exercise, value, local_date, set_no: 1, logged_at: '', 
})

/** The same worked week as tests/db/rules.test.ts: a 12-day streak and 1 gem on Monday 2 March 2026. */
function seed(): EngineState {
  const s: EngineState = { tz: 'Europe/London', joined_on: '2026-02-18', auto_protect: true, sets: [], days: [], pauses: [],
    ledger: [{ change: 1, reason: 'signup', earned_on: '2026-02-18', week_start: '2026-02-16' }, { change: 0, reason: 'weekly', earned_on: '2026-02-23', week_start: '2026-02-23' }] }
  for (let i = 0; i < 12; i++) {
    const d = new Date(Date.UTC(2026, 1, 18 + i)).toISOString().slice(0, 10)
    s.days.push({ date: d, status: 'logged', streak_after: i + 1, points: 20, top: 'walk' })
  }
  return s
}

describe('engine: the worked week', () => {
  it('matches the PRD table day by day', () => {
    const s = seed()
    expect(streakNow(s, at('2026-03-01T20:00:00Z'))).toBe(12)
    grantWeekly(s, at('2026-03-02T00:05:00Z'))
    s.sets.push(set('walk', 2, '2026-03-02'))
    expect([streakNow(s, at('2026-03-02T10:01:00Z')), balance(s)]).toEqual([13, 2])

    for (const r of [12, 10, 10]) s.sets.push(set('pushups', r, '2026-03-03'))
    settle(s, W, at('2026-03-03T10:00:00Z'))
    expect([streakNow(s, at('2026-03-03T10:00:00Z')), balance(s)]).toEqual([14, 2])

    planPause(s, '2026-03-04', at('2026-03-04T08:00:00Z'))
    expect([streakNow(s, at('2026-03-04T08:01:00Z')), balance(s)]).toEqual([14, 1])

    settle(s, W, at('2026-03-05T12:30:00Z'))
    expect([streakNow(s, at('2026-03-05T12:30:00Z')), balance(s)]).toEqual([14, 1])

    settle(s, W, at('2026-03-06T12:30:00Z'))
    expect([streakNow(s, at('2026-03-06T12:30:00Z')), balance(s)]).toEqual([14, 0])
    expect(s.days.find((d) => d.date === '2026-03-05')).toMatchObject({ status: 'gem', gem_kind: 'auto' })

    s.sets.push(set('squats', 15, '2026-03-06')) // logged at 9am on Saturday
    expect([streakNow(s, at('2026-03-07T09:01:00Z')), balance(s)]).toEqual([15, 0])
    s.sets.push(set('plank', 60, '2026-03-07'))
    expect(streakNow(s, at('2026-03-07T10:01:00Z'))).toBe(16)

    settle(s, W, at('2026-03-08T12:30:00Z'))
    expect(streakNow(s, at('2026-03-08T12:30:00Z'))).toBe(16)
    grantWeekly(s, at('2026-03-09T00:05:00Z'))
    settle(s, W, at('2026-03-09T12:30:00Z'))
    expect(streakNow(s, at('2026-03-09T12:30:00Z'))).toBe(0)
    expect(s.days.find((d) => d.date === '2026-03-08')?.status).toBe('missed')
    expect(balance(s)).toBe(1)
  })

  it('settling twice changes nothing', () => {
    const s = seed()
    settle(s, W, at('2026-03-10T12:30:00Z'))
    const snap = JSON.stringify(s)
    expect(settle(s, W, at('2026-03-10T12:30:00Z'))).toBe(0)
    expect(JSON.stringify(s)).toBe(snap)
  })

  it('gives a paused gem back when you log anyway, and when you cancel', () => {
    const s = seed()
    planPause(s, '2026-03-02', at('2026-03-02T08:00:00Z'))
    expect(balance(s)).toBe(0)
    s.sets.push(set('walk', 3, '2026-03-02'))
    expect(balance(s) + refundable(s)).toBe(1)
    settle(s, W, at('2026-03-03T12:30:00Z'))
    expect(balance(s)).toBe(1)
    expect(s.pauses).toEqual([])
    planPause(s, '2026-03-05', at('2026-03-03T13:00:00Z'))
    cancelPause(s, '2026-03-05', at('2026-03-03T13:00:00Z'))
    expect(balance(s)).toBe(1)
  })

  it('keeps a streak across the March clock change and New Year', () => {
    const s: EngineState = { tz: 'Europe/London', joined_on: '2026-03-26', auto_protect: true, sets: [], days: [], pauses: [], ledger: [] }
    for (let i = 0; i < 6; i++) s.sets.push(set('walk', 1, new Date(Date.UTC(2026, 2, 26 + i)).toISOString().slice(0, 10)))
    settle(s, W, at('2026-04-01T09:00:00Z'))
    expect(streakNow(s, at('2026-04-01T09:00:00Z'))).toBe(6)
    const y: EngineState = { tz: 'Europe/London', joined_on: '2026-12-29', auto_protect: true, sets: [], days: [], pauses: [], ledger: [] }
    for (const d of ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']) y.sets.push(set('walk', 1, d))
    settle(y, W, at('2027-01-03T09:00:00Z'))
    expect(streakNow(y, at('2027-01-03T09:00:00Z'))).toBe(5)
  })
})

import { describe, expect, it } from 'vitest'
import { todayStones } from '../src/lib/stones'
import { amount, shortAmount } from '../src/lib/exercises'
import type { Status } from '../src/types'

const ex = [
  { id: 'walk', name: 'Walking', unit: 'km', points: 10, per_units: 1, max_per_day: 60 },
  { id: 'pushups', name: 'Push-ups', unit: 'reps', points: 0.5, per_units: 1, max_per_day: 1000 },
  { id: 'plank', name: 'Plank', unit: 'sec', points: 5, per_units: 60, max_per_day: 3600 },
  { id: 'squats', name: 'Squats', unit: 'reps', points: 0.4, per_units: 1, max_per_day: 1000 },
] as const

const status = (days: Status['days']): Status =>
  ({ today: '2026-03-10', days, exercises: ex }) as unknown as Status

describe('todayStones', () => {
  it('starts after the last missed day and keeps gem days', () => {
    const s = todayStones(
      status([
        { date: '2026-03-05', status: 'logged', streak_after: 1, points: 20, top: 'walk' },
        { date: '2026-03-06', status: 'missed', streak_after: 0, points: 0, top: null },
        { date: '2026-03-07', status: 'logged', streak_after: 1, points: 30, top: 'pushups' },
        { date: '2026-03-08', status: 'gem', gem_kind: 'auto', streak_after: 1, points: 0, top: null },
        { date: '2026-03-09', status: 'logged', streak_after: 2, points: 25, top: 'plank' },
      ]),
      [],
    )
    expect(s.map((x) => x.kind)).toEqual(['pushups', 'gem', 'plank'])
  })

  it('adds a stone for today as soon as one set is logged', () => {
    const s = todayStones(status([{ date: '2026-03-09', status: 'logged', streak_after: 1, points: 20, top: 'walk' }]), [
      { id: 'a', exercise: 'squats', value: 30, local_date: '2026-03-10', set_no: 1, logged_at: '' },
    ])
    expect(s).toHaveLength(2)
    expect(s[1].kind).toBe('squats')
    expect(s[1].points).toBeCloseTo(12)
  })

  it('shows at most ten stones', () => {
    const days = Array.from({ length: 15 }, (_, i) => ({
      date: `2026-02-${String(i + 10).padStart(2, '0')}`, status: 'logged' as const, streak_after: i + 1, points: 20, top: 'walk' as const,
    }))
    expect(todayStones(status(days), [])).toHaveLength(10)
  })
})

describe('amounts', () => {
  it('formats each exercise', () => {
    const km = { unit: 'km' as const, per: 1 }
    expect(amount('walk', 2.04, km)).toBe('2 km')
    expect(amount('plank', 90, km)).toBe('1 min 30 sec')
    expect(amount('pushups', 12, km)).toBe('12 reps')
    expect(shortAmount('plank', 90)).toBe('1:30')
    expect(shortAmount('plank', 60)).toBe('1m')
  })
})

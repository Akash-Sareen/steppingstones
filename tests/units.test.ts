import { describe, expect, it } from 'vitest'
import { calorieInputs, estimate, roundKcal } from '../src/lib/calories'
import { trendLine } from '../src/components/WeightChart'
import { emptyBody, heightText, shownNumber, stepsFromHeight, toKg, toKm, walkText, walkUnit, weightNumber, weightText } from '../src/lib/units'

const settings = (p: Partial<ReturnType<typeof emptyBody>['settings']>) => ({ ...emptyBody().settings, ...p })

describe('walking units', () => {
  it('reads back what was typed', () => {
    for (const s of [settings({ walk_unit: 'mi' }), settings({ walk_unit: 'steps', height_cm: 175 }), settings({ walk_unit: 'steps', steps_per_km: 1320 })]) {
      const w = walkUnit(s)
      const typed = w.unit === 'mi' ? [0.1, 1.5, 3.1, 26.2] : [500, 1000, 3000, 12340]
      for (const n of typed) expect(shownNumber(toKm(n, w), w)).toBe(n)
    }
  })

  it('uses your own steps first, then height, then a typical height', () => {
    expect(walkUnit(settings({ walk_unit: 'steps', steps_per_km: 1300, height_cm: 190 })).per).toBe(1300)
    expect(walkUnit(settings({ walk_unit: 'steps', height_cm: 175 })).per).toBe(stepsFromHeight(175))
    expect(walkUnit(settings({ walk_unit: 'steps' })).per).toBe(stepsFromHeight(170))
  })

  it('names the unit', () => {
    expect(walkText(2, walkUnit(settings({ walk_unit: 'mi' })))).toBe('1.2 mi')
    expect(walkText(2, walkUnit(settings({ walk_unit: 'steps', steps_per_km: 1500 })))).toBe('3,000 steps')
  })
})

describe('weight and height', () => {
  it('shows each unit and converts back', () => {
    expect(weightText(72.4, 'kg')).toBe('72.4 kg')
    expect(weightText(72.4, 'lb')).toBe('159.6 lb')
    expect(weightText(72.4, 'st')).toBe('11 st 6 lb')
    expect(toKg(weightNumber(72.4, 'lb'), 'lb')).toBeCloseTo(72.4, 6)
    expect(heightText(175, 'ft')).toBe('5 ft 9 in')
  })

  it('smooths the trend, moving further after a longer gap', () => {
    const near = trendLine([{ date: '2026-03-01', kg: 70 }, { date: '2026-03-02', kg: 72 }])[1].kg
    const far = trendLine([{ date: '2026-03-01', kg: 70 }, { date: '2026-03-31', kg: 72 }])[1].kg
    expect(near).toBeGreaterThan(70)
    expect(far).toBeGreaterThan(near)
    expect(far).toBeLessThan(72)
  })
})

describe('calories', () => {
  const full = settings({ calories_on: true, height_cm: 175, birth_year: 1996, sex: 'male' })
  const weights = [{ date: '2026-03-01', kg: 70 }]

  it('asks for what is missing, and only estimates for adults', () => {
    expect(calorieInputs(settings({}), [], 2026).missing).toEqual(['height', 'weight', 'year of birth', 'sex'])
    expect(calorieInputs({ ...full, birth_year: 2012 }, weights, 2026).ready).toBeNull()
  })

  it('adds workouts on top of a normal day', () => {
    const r = calorieInputs(full, weights, 2026).ready!
    // resting 10*70 + 6.25*175 - 5*30 + 5 = 1648.75, sitting day x1.4
    const rest = estimate(r, {}, 1)
    expect(rest.byMidnight).toBeCloseTo(2308.25, 2)
    const walked = estimate(r, { walk: 5, plank: 60 }, 0.5)
    expect(walked.living).toBeCloseTo(1154.125, 2)
    expect(walked.parts.map((p) => p.id)).toEqual(['walk', 'plank'])
    expect(walked.parts[0].kcal).toBeCloseTo(196, 6)
    expect(walked.soFar).toBeCloseTo(walked.living + 196 + 2.1, 6)
    expect(roundKcal(walked.byMidnight)).toBe('2,510')
  })
})

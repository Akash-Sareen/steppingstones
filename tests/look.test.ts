import { describe, expect, it } from 'vitest'
import { dayNumber, lookOf, PATTERNS, STONE_COLORS } from '../src/lib/look'
import { pilesFromBoard, todayStones } from '../src/lib/stones'
import type { Board, Status } from '../src/types'

describe('stone looks', () => {
  const start = dayNumber('2026-01-01')
  const year = Array.from({ length: 365 }, (_, i) => lookOf(start + i))

  it('is the same every time for the same day', () => {
    expect(year).toEqual(Array.from({ length: 365 }, (_, i) => lookOf(start + i)))
  })

  it('never repeats a colour or a pattern two days running', () => {
    for (let i = 1; i < year.length; i++) {
      expect(year[i].color).not.toBe(year[i - 1].color)
      expect(year[i].pattern).not.toBe(year[i - 1].pattern)
    }
  })

  it('keeps any ten days colourful and uses everything', () => {
    for (let i = 0; i + 10 <= year.length; i++) expect(new Set(year.slice(i, i + 10).map((l) => l.color)).size).toBeGreaterThanOrEqual(5)
    expect(new Set(year.map((l) => l.color)).size).toBe(STONE_COLORS.length)
    expect(new Set(year.map((l) => l.pattern)).size).toBe(PATTERNS.length)
  })

  it('gives your stone the same look on Today and in Friends', () => {
    const day = { date: '2026-03-09', points: 20, top: 'walk' as const }
    const [mine] = todayStones({ today: '2026-03-10', days: [{ ...day, status: 'logged', streak_after: 1 }], exercises: [] } as unknown as Status, [])
    const [pile] = pilesFromBoard({ week_start: '2026-03-09', final: false, people: [{ user_id: 'x', me: true, display_name: 'A', days: [{ ...day, totals: null }] }] } as unknown as Board)
    expect(pile.stones[0].id).toBe(mine.id)
  })
})

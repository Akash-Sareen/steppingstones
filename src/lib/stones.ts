import type { StoneSpec, PileSpec } from '../components/cairn3d'
import type { Board, DayResult, ExerciseInfo, SetRow, Status } from '../types'
import { addDays, diffDays, formatDay } from './dates'
import { EX } from './exercises'
import { dayPoints, topExercise } from './scoring'

const stoneId = (date: string) => diffDays(date, '2020-01-01')

/** The last 10 days of the current streak, oldest first. A gem day is a gem stone. */
export function todayStones(status: Status, todaySets: SetRow[]): StoneSpec[] {
  const run: DayResult[] = []
  for (let i = status.days.length - 1; i >= 0; i--) {
    const d = status.days[i]
    if (d.status === 'missed') break
    run.unshift(d)
  }
  const out: StoneSpec[] = run.map((d) => ({
    id: stoneId(d.date),
    kind: d.status === 'gem' ? 'gem' : (d.top ?? 'walk'),
    points: d.points,
    tip:
      formatDay(d.date, { weekday: 'short', day: 'numeric', month: 'short' }) + '. ' +
      (d.status === 'gem' ? (d.gem_kind === 'auto' ? 'A gem held this day.' : 'A planned rest day.') : `${d.top ? EX[d.top].name : 'Workout'} led, ${Math.round(d.points)} points.`),
  }))
  if (todaySets.length) {
    const top = topExercise(todaySets, status.exercises as ExerciseInfo[])
    const pts = dayPoints(todaySets, status.exercises as ExerciseInfo[])
    out.push({
      id: stoneId(status.today),
      kind: top ?? 'walk',
      points: pts,
      tip: `Today. ${top ? EX[top].name : 'Workout'} leads, ${Math.round(pts)} points so far.`,
    })
  }
  return out.slice(-10)
}

const hash = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 9973; return h }

/** One pile per person for the chosen week. Hidden totals show as plain grey stones. */
export function pilesFromBoard(b: Board): PileSpec[] {
  return b.people.map((p) => ({
    key: p.user_id,
    name: p.me ? 'You' : p.display_name.split(' ')[0],
    sub: `${Math.round(p.points)} pts`,
    stones: p.days
      .filter((d) => d.points > 0)
      .map((d) => ({ id: 200 + hash(p.user_id) + diffDays(d.date, b.week_start), kind: d.top ?? 'grey', points: d.points })),
  }))
}

export { addDays }

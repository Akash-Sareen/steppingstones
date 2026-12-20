import { useEffect, useMemo, useState } from 'react'
import { api } from '../lib'
import { StoneIcon } from '../components/StoneIcon'
import { addDays, formatDay, isoWeekday, mondayOf } from '../lib/dates'
import { amount, EX } from '../lib/exercises'
import { EXERCISE_IDS, type ExerciseId, type Progress as P, type SetRow } from '../types'
import { dayPoints, topExercise } from '../lib/scoring'
import { useApp } from '../store'

const WD = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

export function Progress() {
  const { status, today, sets } = useApp()
  const [prog, setProg] = useState<P | null>(null)
  const [metric, setMetric] = useState<ExerciseId>('walk')
  const [pick, setPick] = useState<string | null>(null)
  const [pickSets, setPickSets] = useState<SetRow[]>([])
  const [err, setErr] = useState('')

  useEffect(() => {
    api.getProgress(12).then(setProg).catch(() => setErr('Progress needs a connection. Try again when you are online.'))
  }, [sets.length, status?.streak.current])

  useEffect(() => {
    if (!pick) return
    api.getSets(pick, pick).then(setPickSets).catch(() => setPickSets([]))
  }, [pick])

  const byDate = useMemo(() => new Map((status?.days ?? []).map((d) => [d.date, d])), [status])
  const month = today.slice(0, 7)
  const first = `${month}-01`
  const lead = isoWeekday(first) - 1
  const cells: (string | null)[] = Array(lead).fill(null)
  for (let d = first; d.startsWith(month); d = addDays(d, 1)) cells.push(d)

  if (!status) return null
  const weeks = prog?.weeks ?? []
  const max = Math.max(1, ...weeks.map((w) => w.totals[metric] ?? 0))
  const thisWeek = mondayOf(today)
  const dayLabel = pick ? formatDay(pick, { weekday: 'long', day: 'numeric', month: 'long' }) : ''
  const shown = pick ? byDate.get(pick) : null

  return (
    <>
      <h2>Progress</h2>
      <div className="row sp" style={{ marginBottom: 8 }}>
        <b>{formatDay(first, { month: 'long', year: 'numeric' })}</b>
        <span className="muted small">{status.streak.longest} day best streak</span>
      </div>
      <div className="cal" role="group" aria-label="Calendar">
        {WD.map((d, i) => <span key={i} aria-hidden="true">{d}</span>)}
        {cells.map((d, i) => {
          if (!d) return <i key={i} />
          const r = byDate.get(d)
          const future = d > today
          const kind = r?.status === 'logged' ? (r.top ?? 'walk') : r?.status === 'gem' ? 'gem' : d === today && sets.some((s) => s.local_date === d) ? (topExercise(sets.filter((s) => s.local_date === d), status.exercises) ?? 'walk') : r?.status === 'missed' ? 'miss' : null
          const label = `${formatDay(d, { weekday: 'long', day: 'numeric', month: 'long' })}: ${r?.status === 'logged' ? 'logged' : r?.status === 'gem' ? 'gem day' : r?.status === 'missed' ? 'missed' : future ? 'not yet' : 'nothing'}`
          return (
            <button key={d} className={future ? 'fut' : ''} aria-pressed={pick === d} aria-label={label} disabled={future} onClick={() => setPick(pick === d ? null : d)}>
              <span>{+d.slice(8)}</span>
              {kind ? <StoneIcon kind={kind} /> : <span style={{ height: 16 }} />}
            </button>
          )
        })}
      </div>
      {pick && (
        <div className="note" role="status">
          <b>{dayLabel}</b>
          {shown?.status === 'gem' && <div>{shown.gem_kind === 'auto' ? 'A gem held your streak.' : 'A planned rest day.'}</div>}
          {pickSets.length > 0 ? (
            <>
              <div>{Math.round(dayPoints(pickSets, status.exercises))} points</div>
              {EXERCISE_IDS.map((id) => {
                const t = pickSets.filter((s) => s.exercise === id).reduce((a, s) => a + s.value, 0)
                return t ? <div key={id}>{EX[id].name}: {amount(id, t)}</div> : null
              })}
            </>
          ) : shown?.status !== 'gem' && <div>Nothing logged.</div>}
        </div>
      )}

      <h3>Weekly totals</h3>
      <div className="chips s" role="group" aria-label="Exercise">
        {EXERCISE_IDS.map((id) => <button key={id} aria-pressed={metric === id} onClick={() => setMetric(id)}>{EX[id].name}</button>)}
      </div>
      {err && <p className="muted">{err}</p>}
      <div className="bars" style={{ ['--c' as string]: EX[metric].color }}>
        <span>12 weeks</span>
        <div className="b" role="img" aria-label={`Weekly ${EX[metric].name}, last twelve weeks`}>
          {weeks.map((w) => (
            <i key={w.week_start} className={w.week_start === thisWeek ? 'now' : ''} style={{ height: `${Math.max(4, ((w.totals[metric] ?? 0) / max) * 100)}%` }} title={`${w.week_start}: ${amount(metric, w.totals[metric] ?? 0)}`} />
          ))}
        </div>
        <span>This week</span>
        <b>{amount(metric, weeks.find((w) => w.week_start === thisWeek)?.totals[metric] ?? 0)}</b>
      </div>

      <h3>Personal bests</h3>
      <p className="muted small" style={{ marginBottom: 6 }}>Most in a single day.</p>
      {EXERCISE_IDS.map((id) => (
        <div className="row sp" key={id} style={{ minHeight: 44, borderTop: '1px solid var(--line)' }}>
          <span className="row"><StoneIcon kind={id} /> {EX[id].name}</span>
          <b>{prog?.bests[id] ? amount(id, prog.bests[id]!) : 'None yet'}</b>
        </div>
      ))}
      <div className="row sp" style={{ minHeight: 44, borderTop: '1px solid var(--line)' }}>
        <span>Days logged</span><b>{prog?.logged_days ?? 0}</b>
      </div>
    </>
  )
}

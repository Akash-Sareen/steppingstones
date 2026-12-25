import { useEffect, useMemo, useState } from 'react'
import { api } from '../lib'
import { StoneIcon } from '../components/StoneIcon'
import { Chevron, Dropdown, Sheet } from '../components/ui'
import { addDays, formatDay, isoWeekday, mondayOf } from '../lib/dates'
import { amount, EX } from '../lib/exercises'
import { EXERCISE_IDS, type ExerciseId, type Progress as P, type SetRow } from '../types'
import { dayNumber, lookOf } from '../lib/look'
import { topExercise } from '../lib/scoring'
import { useApp } from '../store'

const WD = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

export function Progress() {
  const { status, today, sets, walk } = useApp()
  const [prog, setProg] = useState<P | null>(null)
  const [metric, setMetric] = useState<ExerciseId>('walk')
  const [pick, setPick] = useState<string | null>(null)
  const [pickSets, setPickSets] = useState<SetRow[] | null>(null)
  const [bests, setBests] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    api.getProgress(12).then((p) => { setProg(p); setErr('') }).catch(() => setErr('Weekly totals need a connection.'))
  }, [sets.length, status?.streak.current])

  useEffect(() => {
    setPickSets(null)
    if (!pick) return
    let stale = false
    api.getSets(pick, pick).then((s) => { if (!stale) setPickSets(s) }).catch(() => { if (!stale) setPickSets([]) })
    return () => { stale = true }
  }, [pick, sets.length])

  const byDate = useMemo(() => new Map((status?.days ?? []).map((d) => [d.date, d])), [status])
  const month = today.slice(0, 7)
  const firstDay = `${month}-01`
  const lead = isoWeekday(firstDay) - 1
  const cells: (string | null)[] = Array(lead).fill(null)
  for (let d = firstDay; d.startsWith(month); d = addDays(d, 1)) cells.push(d)

  if (!status) return null
  const weeks = prog?.weeks ?? []
  const max = Math.max(1, ...weeks.map((w) => w.totals[metric] ?? 0))
  const thisWeek = mondayOf(today)
  const todaySets = sets.filter((s) => s.local_date === today)
  const logged = cells.filter((d) => d && (byDate.get(d)?.status === 'logged' || (d === today && todaySets.length))).length

  function dayLine() {
    if (!pick) return `${logged} day${logged === 1 ? '' : 's'} logged, best streak ${status!.streak.longest}`
    const r = byDate.get(pick)
    const mine = pick === today ? todaySets : pickSets
    const parts = mine
      ? EXERCISE_IDS.flatMap((id) => {
          const t = mine.filter((s) => s.exercise === id).reduce((a, s) => a + s.value, 0)
          return t ? [`${EX[id].name} ${amount(id, t, walk)}`] : []
        })
      : []
    const what = parts.length ? parts.join(', ')
      : r?.status === 'gem' ? (r.gem_kind === 'auto' ? 'A gem held your streak' : 'A planned rest day')
      : !mine ? (r?.status === 'logged' ? 'Logged' : 'Loading') : 'Nothing logged'
    return `${formatDay(pick, { day: 'numeric', month: 'long' })}. ${what}`
  }

  return (
    <>
      <h1 className="title">{formatDay(firstDay, { month: 'long' })}</h1>
      <p className="sub" role="status">{dayLine()}</p>
      <div className="cal" role="group" aria-label="Calendar">
        {WD.map((d, i) => <span key={i} aria-hidden="true">{d}</span>)}
        {cells.map((d, i) => {
          if (!d) return <i key={i} />
          const r = byDate.get(d)
          const future = d > today
          const mine = d === today ? todaySets : []
          const kind = mine.length ? (topExercise(mine, status.exercises) ?? 'walk') : r?.status === 'logged' ? (r.top ?? 'walk') : r?.status === 'gem' ? 'gem' : r?.status === 'missed' && d !== today ? 'miss' : null
          const label = `${formatDay(d, { weekday: 'long', day: 'numeric', month: 'long' })}: ${mine.length || r?.status === 'logged' ? 'logged' : r?.status === 'gem' ? 'gem day' : r?.status === 'missed' ? 'missed' : future ? 'not yet' : 'nothing'}`
          return (
            <button key={d} className={future ? 'fut' : ''} aria-pressed={pick === d} aria-label={label} disabled={future} onClick={() => setPick(pick === d ? null : d)}>
              {kind ? <StoneIcon kind={kind} color={lookOf(dayNumber(d)).color} width={30} height={17} /> : <i />}
              <span>{+d.slice(8)}</span>
            </button>
          )
        })}
      </div>

      <div className="weekhead">
        <Dropdown label="Exercise" value={metric} options={EXERCISE_IDS.map((id) => ({ value: id, label: EX[id].name }))} onChange={setMetric} />
        <span className="muted">{err || `${amount(metric, weeks.find((w) => w.week_start === thisWeek)?.totals[metric] ?? 0, walk)} this week`}</span>
      </div>
      <div className="bars" role="img" aria-label={`Weekly ${EX[metric].name}, last twelve weeks`}>
        {weeks.map((w) => (
          <i key={w.week_start}
            style={{ height: `${Math.max(4, ((w.totals[metric] ?? 0) / max) * 100)}%`, background: w.week_start === thisWeek ? EX[metric].color : undefined }}
            title={`${w.week_start}: ${amount(metric, w.totals[metric] ?? 0, walk)}`} />
        ))}
      </div>
      <button className="menurow bests" onClick={() => setBests(true)}><span className="grow">Personal bests</span><Chevron /></button>

      {bests && (
        <Sheet title="Personal bests" onClose={() => setBests(false)}>
          <p className="muted">Most in a single day.</p>
          {EXERCISE_IDS.map((id) => (
            <div className="item" key={id}>
              <StoneIcon kind={id} width={34} height={20} />
              <span className="name grow">{EX[id].name}</span>
              <b className="value">{prog?.bests[id] ? amount(id, prog.bests[id]!, walk) : 'None yet'}</b>
            </div>
          ))}
          <div className="item"><span className="name grow">Days logged in all</span><b className="value">{(prog?.logged_days ?? 0) + (todaySets.length && byDate.get(today)?.status !== 'logged' ? 1 : 0)}</b></div>
        </Sheet>
      )}
    </>
  )
}

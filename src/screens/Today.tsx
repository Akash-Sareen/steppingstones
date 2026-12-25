import { useEffect, useRef, useState } from 'react'
import { StoneIcon } from '../components/StoneIcon'
import { CloseIcon, Dropdown, MinusIcon, PlusIcon, Sheet } from '../components/ui'
import { addDays } from '../lib/dates'
import { amount, EX, plusLabel, total } from '../lib/exercises'
import { EXERCISE_IDS, type ExerciseId, type SetRow } from '../types'
import { calorieInputs, estimate, roundKcal } from '../lib/calories'
import { localParts, deviceTimeZone } from '../lib/dates'
import { shownNumber, toKm, WALK_UNITS } from '../lib/units'
import { useApp } from '../store'

export function Today() {
  const { status, today, setsFor, logSet, removeSet, lastValue, showToast, streak, body, walk } = useApp()
  const [calories, setCalories] = useState(false)
  const [open, setOpen] = useState<ExerciseId | null>(null)
  const [day, setDay] = useState(today)
  const [repeat, setRepeat] = useState(false)
  useEffect(() => { setDay(today) }, [today])
  if (!status) return null

  const yesterday = addDays(today, -1)
  const yestSets = setsFor(yesterday)
  const todaySets = setsFor(today)

  // only when it is switched on and every input is there
  const inputs = body.settings.calories_on ? calorieInputs(body.settings, body.weights, +today.slice(0, 4)).ready : null
  let kcal: ReturnType<typeof estimate> | null = null
  const done: Partial<Record<ExerciseId, number>> = {}
  for (const s of todaySets) done[s.exercise] = (done[s.exercise] ?? 0) + s.value
  if (inputs) {
    const now = localParts(Date.now(), status.profile?.timezone ?? deviceTimeZone())
    kcal = estimate(inputs, done, (now.h * 60 + now.mi) / 1440)
  }

  async function quick(ex: ExerciseId) {
    const v = lastValue(ex)
    const r = await logSet(ex, v, today)
    if (!r.ok) return showToast(r.error ?? 'Could not save')
    try { navigator.vibrate?.(12) } catch { /* not supported */ }
    showToast(`${EX[ex].name}, ${amount(ex, v, walk)} added`, () => void removeSet(r.id!))
  }

  return (
    <>
      <div className="streak">
        <h1>{streak}</h1>
        <p>day streak</p>
        {kcal && (
          <button onClick={() => setCalories(true)} aria-label={`About ${roundKcal(kcal.soFar)} calories so far today`}>about {roundKcal(kcal.soFar)} kcal</button>
        )}
      </div>

      <div className="rows">
        {status.streak.yesterday_rescue ? (
          <p className="banner" role="status">
            <span>Yesterday is still open until noon.</span>
            <button onClick={() => { setDay(yesterday); setOpen('walk') }}>Log it</button>
          </p>
        ) : status.streak.paused_today && !todaySets.length ? (
          <p className="banner" role="status"><span>Resting today. A gem holds your streak.</span></p>
        ) : null}
        {EXERCISE_IDS.map((id) => {
          const sum = todaySets.filter((s) => s.exercise === id).reduce((a, s) => a + s.value, 0)
          const last = lastValue(id)
          return (
            <div className="line" key={id}>
              <button className="open" onClick={() => { setDay(today); setOpen(id) }} aria-label={`Log ${EX[id].name}`}>
                <StoneIcon kind={id} width={34} height={20} />
                <b>{EX[id].name}</b>
                <span>{sum ? total(id, sum, walk) : ''}</span>
              </button>
              <button className="pill" onClick={() => void quick(id)} aria-label={`Add ${amount(id, last, walk)} of ${EX[id].name}`}>{plusLabel(id, last, walk)}</button>
            </div>
          )
        })}
        <div className="repeat">
          {!todaySets.length && yestSets.length > 0 && <button onClick={() => setRepeat(true)}>Repeat yesterday</button>}
        </div>
      </div>

      {open && (
        <LogSheet ex={open} day={day} setDay={setDay} canYesterday={status.yesterday_open} today={today}
          daySets={setsFor(day).filter((s) => s.exercise === open)} onClose={() => setOpen(null)} />
      )}
      {calories && kcal && (
        <Sheet title="Calories today" onClose={() => setCalories(false)}>
          <p className="big figure">About {roundKcal(kcal.soFar)}</p>
          <p className="muted">kcal so far, about {roundKcal(kcal.byMidnight)} by midnight</p>
          <div className="split" aria-hidden="true">
            <i style={{ flexGrow: kcal.living, background: 'var(--soft)' }} />
            {kcal.parts.map((p) => <i key={p.id} style={{ flexGrow: p.kcal, background: EX[p.id].color }} />)}
          </div>
          {[{ key: 'living', name: 'Everyday living', color: 'var(--soft)', kcal: kcal.living },
            ...kcal.parts.map((p) => ({ key: p.id, name: `${EX[p.id].name}, ${amount(p.id, done[p.id]!, walk)}`, color: EX[p.id].color, kcal: p.kcal }))].map((p) => (
            <div className="item" key={p.key}>
              <i className="key" style={{ background: p.color }} />
              <span className="grow">{p.name}</span>
              <b className="value">{p.kcal < 10 ? 'under 10' : roundKcal(p.kcal)}</b>
            </div>
          ))}
          <p className="muted small foot">An estimate from your age, height, weight and what you log.</p>
        </Sheet>
      )}
      {repeat && <RepeatSheet from={yestSets} onClose={() => setRepeat(false)} />}
    </>
  )
}

function parseValue(ex: ExerciseId, text: string, steps = false): number {
  const t = text.trim()
  if (ex === 'walk' && steps) return Number(t.replace(/[,\s]/g, ''))
  if (ex === 'plank' && t.includes(':')) {
    const [m, s] = t.split(':')
    return (Number(m) || 0) * 60 + (Number(s) || 0)
  }
  return Number(t.replace(',', '.'))
}

function LogSheet({ ex, day, setDay, canYesterday, today, daySets, onClose }: {
  ex: ExerciseId; day: string; setDay: (d: string) => void; canYesterday: boolean; today: string; daySets: SetRow[]; onClose: () => void
}) {
  const { lastValue, logSet, removeSet, showToast, weights, walk } = useApp()
  const e = EX[ex]
  const isWalk = ex === 'walk'
  const inc = isWalk ? WALK_UNITS[walk.unit].inc : e.inc
  const [text, setText] = useState(() => String(isWalk ? shownNumber(lastValue(ex), walk) : +lastValue(ex).toFixed(1)))
  const [timer, setTimer] = useState(false)
  const t0 = useRef(0)
  const max = (weights.find((w) => w.id === ex)?.max_per_day ?? 1000) * (isWalk ? walk.per : 1)
  const val = parseValue(ex, text, walk.unit === 'steps') // as typed
  const stored = isWalk ? toKm(val, walk) : val

  useEffect(() => {
    if (!timer) return
    t0.current = Date.now()
    const i = setInterval(() => setText(String(Math.round((Date.now() - t0.current) / 1000))), 250)
    return () => clearInterval(i)
  }, [timer])

  const bump = (d: number) => { setTimer(false); setText(String(+Math.max(0, Math.min(max, (Number.isFinite(val) ? val : 0) + d)).toFixed(1))) }

  async function save() {
    setTimer(false)
    const r = await logSet(ex, stored, day)
    if (!r.ok) return showToast(r.error ?? 'Could not save')
    try { navigator.vibrate?.(12) } catch { /* not supported */ }
    showToast(`${e.name}, ${amount(ex, stored, walk)} added${day === today ? '' : ' to yesterday'}`, () => void removeSet(r.id!))
    onClose()
  }

  async function remove(s: SetRow) {
    if (!(await removeSet(s.id))) return
    showToast(`${e.name}, ${amount(ex, s.value, walk)} removed`, () => void logSet(ex, s.value, s.local_date))
  }

  return (
    <Sheet title={e.name} onClose={onClose}>
      <div className="step">
        <button onClick={() => bump(-inc)} aria-label="Less"><MinusIcon /></button>
        <input
          value={text}
          onChange={(ev) => { setTimer(false); setText(ev.target.value) }}
          inputMode={ex === 'plank' ? 'text' : 'decimal'}
          aria-label={`${e.name} in ${isWalk ? WALK_UNITS[walk.unit].long : e.unitLabel}`}
          onKeyDown={(ev) => { if (ev.key === 'Enter') void save() }}
        />
        <button onClick={() => bump(inc)} aria-label="More"><PlusIcon /></button>
      </div>
      <p className="unit">{ex === 'plank' ? (Number.isFinite(val) && val >= 60 ? `seconds (${amount(ex, val, walk)})` : 'seconds, or type m:ss')
        : !isWalk ? e.unitLabel
        : walk.unit === 'steps' ? `steps on this walk, about ${+(Number.isFinite(stored) ? stored : 0).toFixed(1)} km`
        : WALK_UNITS[walk.unit].long}</p>
      <button className="wide main" onClick={() => void save()}>{ex === 'walk' ? 'Add walk' : 'Add set'}</button>
      <div className="logbar">
        {canYesterday ? (
          <Dropdown label="Day" value={day === today ? 'today' : 'yesterday'} options={[{ value: 'today', label: 'Today' }, { value: 'yesterday', label: 'Yesterday' }]}
            onChange={(v) => setDay(v === 'today' ? today : addDays(today, -1))} />
        ) : <span>Today</span>}
        {ex === 'plank' && (
          <button className="text" onClick={() => { if (!timer) setText('0'); setTimer(!timer) }}>{timer ? 'Stop timer' : 'Start timer'}</button>
        )}
      </div>
      {daySets.length > 0 && (
        <div className="logged" role="group" aria-label="Logged. Tap to remove.">
          {daySets.map((s) => (
            <button key={s.id} onClick={() => void remove(s)} aria-label={`Remove ${amount(ex, s.value, walk)}`}>
              <span>{amount(ex, s.value, walk)}</span><CloseIcon size={10} />
            </button>
          ))}
        </div>
      )}
    </Sheet>
  )
}

/** L5: copy all of yesterday's sets, then edit before saving. */
function RepeatSheet({ from, onClose }: { from: SetRow[]; onClose: () => void }) {
  const { logSet, showToast, today, removeSet, walk } = useApp()
  const [rows, setRows] = useState(() => from.map((s) => {
    const text = String(s.exercise === 'walk' ? shownNumber(s.value, walk) : +s.value.toFixed(1))
    return { key: s.id, ex: s.exercise, text, was: text, stored: s.value }
  }))
  const [busy, setBusy] = useState(false)

  async function saveAll() {
    setBusy(true)
    const ids: string[] = []
    for (const r of rows) {
      const typed = parseValue(r.ex, r.text, walk.unit === 'steps')
      // an untouched row copies the exact amount, with no rounding on the way
      const v = r.text === r.was ? r.stored : r.ex === 'walk' ? toKm(typed, walk) : typed
      if (!(v > 0)) continue
      const res = await logSet(r.ex, v, today)
      if (!res.ok) { showToast(res.error ?? 'Could not save'); setBusy(false); return }
      ids.push(res.id!)
    }
    showToast('Yesterday copied', () => ids.forEach((id) => void removeSet(id)))
    onClose()
  }

  return (
    <Sheet title="Repeat yesterday" onClose={onClose}>
      <p className="muted">Change anything you like, then save.</p>
      {rows.map((r, i) => (
        <div className="item" key={r.key}>
          <StoneIcon kind={r.ex} width={34} height={20} />
          <span className="grow">{EX[r.ex].name}</span>
          <input
            className="field num" type="text" inputMode="decimal" value={r.text}
            onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
            aria-label={`${EX[r.ex].name} ${r.ex === 'walk' ? WALK_UNITS[walk.unit].long : EX[r.ex].unitLabel}`}
          />
          <span className="muted unitname">{r.ex === 'walk' ? (walk.unit === 'steps' ? 'steps' : walk.unit) : EX[r.ex].unitLabel === 'seconds' ? 'sec' : EX[r.ex].unitLabel}</span>
          <button className="icon" aria-label={`Leave out ${EX[r.ex].name}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}><CloseIcon size={12} /></button>
        </div>
      ))}
      <button className="wide main" disabled={busy || rows.length === 0} onClick={() => void saveAll()}>Save {rows.length} set{rows.length === 1 ? '' : 's'}</button>
    </Sheet>
  )
}

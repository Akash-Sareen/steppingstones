import { useEffect, useRef, useState } from 'react'
import { StoneIcon } from '../components/StoneIcon'
import { addDays, formatDay } from '../lib/dates'
import { amount, EX, shortAmount } from '../lib/exercises'
import { EXERCISE_IDS, type ExerciseId, type SetRow } from '../types'
import { useApp } from '../store'

export function Today() {
  const { status, today, sets, setsFor, logSet, removeSet, lastValue, showToast, streak } = useApp()
  const [open, setOpen] = useState<ExerciseId | null>(null)
  const [day, setDay] = useState(today)
  const [repeat, setRepeat] = useState(false)
  useEffect(() => { setDay(today) }, [today])
  if (!status) return null

  const yesterday = addDays(today, -1)
  const yestSets = setsFor(yesterday)
  const daySets = setsFor(day)
  const loggedToday = setsFor(today).length > 0

  async function quick(ex: ExerciseId) {
    const v = lastValue(ex)
    const r = await logSet(ex, v, today)
    if (!r.ok) return showToast(r.error ?? 'Could not save')
    try { navigator.vibrate?.(12) } catch { /* not supported */ }
    showToast(`${EX[ex].name}: ${amount(ex, v)} added`, () => void removeSet(r.id!))
  }

  if (repeat) return <RepeatSheet from={yestSets} onClose={() => setRepeat(false)} />
  if (open) {
    return (
      <LogSheet
        ex={open}
        day={day}
        setDay={setDay}
        canYesterday={status.yesterday_open}
        today={today}
        daySets={daySets.filter((s) => s.exercise === open)}
        onClose={() => setOpen(null)}
      />
    )
  }

  return (
    <>
      <h2>{formatDay(today, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
      {status.streak.yesterday_rescue && (
        <div className="banner" role="status">
          <b>Yesterday is still open until noon.</b> Log it to keep your streak.
          <button className="pill" style={{ marginLeft: 8, minHeight: 36 }} onClick={() => { setDay(yesterday); setOpen('walk') }}>Log yesterday</button>
        </div>
      )}
      {status.streak.paused_today && !loggedToday && (
        <div className="banner" role="status">Resting today. Your streak is held and a gem is set aside. Logging anyway brings the gem back.</div>
      )}
      <div className="tiles">
        {EXERCISE_IDS.map((id) => {
          const mine = daySets.filter((s) => s.exercise === id)
          const total = mine.reduce((a, s) => a + s.value, 0)
          const last = lastValue(id)
          return (
            <div className="tile" key={id} style={{ ['--c' as string]: EX[id].color }}>
              <button onClick={() => { setDay(today); setOpen(id) }} aria-label={`Log ${EX[id].name}`}>
                <StoneIcon kind={id} />
                <div>
                  <b>{EX[id].name}</b>
                  <span>{total ? `${amount(id, total)}${id === 'walk' ? '' : `, ${mine.length} set${mine.length > 1 ? 's' : ''}`}` : 'Not yet'}</span>
                </div>
              </button>
              <button className="q" onClick={() => quick(id)} aria-label={`Add ${amount(id, last)} of ${EX[id].name}`}>
                +{shortAmount(id, last)}
              </button>
            </div>
          )
        })}
      </div>
      <button className="wide" style={{ marginTop: 12 }} disabled={yestSets.length === 0 || loggedToday} onClick={() => setRepeat(true)}>
        Repeat yesterday
      </button>
      {!loggedToday && streak > 0 && <p className="muted small" style={{ marginTop: 12 }}>One set of anything keeps your {streak}-day streak going.</p>}
    </>
  )
}

function parseValue(ex: ExerciseId, text: string): number {
  const t = text.trim()
  if (ex === 'plank' && t.includes(':')) {
    const [m, s] = t.split(':')
    return (Number(m) || 0) * 60 + (Number(s) || 0)
  }
  return Number(t.replace(',', '.'))
}

function LogSheet({ ex, day, setDay, canYesterday, today, daySets, onClose }: {
  ex: ExerciseId; day: string; setDay: (d: string) => void; canYesterday: boolean; today: string; daySets: SetRow[]; onClose: () => void
}) {
  const { lastValue, logSet, removeSet, showToast, weights } = useApp()
  const e = EX[ex]
  const [text, setText] = useState(() => String(+lastValue(ex).toFixed(1)))
  const [timer, setTimer] = useState(false)
  const t0 = useRef(0)
  const max = weights.find((w) => w.id === ex)?.max_per_day ?? 1000
  const val = parseValue(ex, text)

  useEffect(() => {
    if (!timer) return
    t0.current = Date.now() - (Number.isFinite(val) ? val * 1000 : 0)
    const i = setInterval(() => setText(String(Math.round((Date.now() - t0.current) / 1000))), 250)
    return () => clearInterval(i)
  }, [timer]) // eslint-disable-line react-hooks/exhaustive-deps

  const bump = (d: number) => { setTimer(false); setText(String(+Math.max(0, Math.min(max, (Number.isFinite(val) ? val : 0) + d)).toFixed(1))) }

  async function save() {
    setTimer(false)
    const r = await logSet(ex, val, day)
    if (!r.ok) return showToast(r.error ?? 'Could not save')
    try { navigator.vibrate?.(12) } catch { /* not supported */ }
    showToast(`${e.name}: ${amount(ex, val)} added`, () => void removeSet(r.id!))
  }

  return (
    <>
      <div className="row sp">
        <h2 style={{ margin: 0 }}>{e.name}</h2>
        <button className="pill" onClick={() => { setTimer(false); onClose() }}>Done</button>
      </div>
      {canYesterday && (
        <div className="chips s" role="group" aria-label="Day">
          <button aria-pressed={day === today} onClick={() => setDay(today)}>Today</button>
          <button aria-pressed={day !== today} onClick={() => setDay(addDays(today, -1))}>Yesterday</button>
        </div>
      )}
      <div className="step">
        <button onClick={() => bump(-e.inc)} aria-label="Less">&minus;</button>
        <input
          value={text}
          onChange={(ev) => { setTimer(false); setText(ev.target.value) }}
          inputMode={ex === 'plank' ? 'text' : 'decimal'}
          aria-label={`${e.name} in ${e.unitLabel}`}
          onKeyDown={(ev) => { if (ev.key === 'Enter') void save() }}
        />
        <button onClick={() => bump(e.inc)} aria-label="More">+</button>
      </div>
      <p className="muted" style={{ textAlign: 'center', marginTop: -4 }}>
        {ex === 'plank' ? (Number.isFinite(val) && val > 0 ? `${amount(ex, val)}. Type seconds or m:ss.` : 'seconds, or type m:ss') : e.unitLabel}
      </p>
      <div className="chips">
        {e.chips.map((c) => <button key={c} onClick={() => bump(c)}>+{c}</button>)}
        {ex === 'plank' && <button aria-pressed={timer} onClick={() => { if (timer) setTimer(false); else { setText('0'); setTimer(true) } }}>{timer ? 'Stop' : 'Start timer'}</button>}
      </div>
      <button className="wide main" onClick={save}>{ex === 'walk' ? 'Add walk' : 'Add set'}</button>
      {daySets.length ? (
        <div className="chips s" aria-label="Sets logged">
          {daySets.map((s) => (
            <button key={s.id} onClick={() => void removeSet(s.id)} aria-label={`Remove ${amount(ex, s.value)}`}>{amount(ex, s.value)} &times;</button>
          ))}
        </div>
      ) : (
        <p className="muted" style={{ marginTop: 12 }}>Last time: {amount(ex, lastValue(ex))}</p>
      )}
    </>
  )
}

/** L5: copy all of yesterday's sets, then edit before saving. */
function RepeatSheet({ from, onClose }: { from: SetRow[]; onClose: () => void }) {
  const { logSet, showToast, today, removeSet } = useApp()
  const [rows, setRows] = useState(() => from.map((s) => ({ key: s.id, ex: s.exercise, text: String(+s.value.toFixed(1)) })))
  const [busy, setBusy] = useState(false)

  async function saveAll() {
    setBusy(true)
    const ids: string[] = []
    for (const r of rows) {
      const v = parseValue(r.ex, r.text)
      if (!(v > 0)) continue
      const res = await logSet(r.ex, v, today)
      if (!res.ok) { showToast(res.error ?? 'Could not save'); setBusy(false); return }
      ids.push(res.id!)
    }
    showToast('Yesterday copied', () => ids.forEach((id) => void removeSet(id)))
    onClose()
  }

  return (
    <>
      <div className="row sp">
        <h2 style={{ margin: 0 }}>Repeat yesterday</h2>
        <button className="pill" onClick={onClose}>Cancel</button>
      </div>
      <p className="muted" style={{ margin: '8px 0' }}>Change anything you like, then save.</p>
      {rows.map((r, i) => (
        <div className="row sp" key={r.key} style={{ borderTop: '1px solid var(--line)', minHeight: 56 }}>
          <span className="row"><StoneIcon kind={r.ex} /> {EX[r.ex].name}</span>
          <span className="row">
            <input
              type="text" inputMode="decimal" style={{ width: 84, textAlign: 'right' }} value={r.text}
              onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
              aria-label={`${EX[r.ex].name} ${EX[r.ex].unitLabel}`}
            />
            <span className="muted small" style={{ width: 44 }}>{EX[r.ex].unitLabel === 'seconds' ? 'sec' : EX[r.ex].unitLabel}</span>
            <button aria-label="Remove" onClick={() => setRows(rows.filter((_, j) => j !== i))}>&times;</button>
          </span>
        </div>
      ))}
      <button className="wide main" style={{ marginTop: 14 }} disabled={busy || rows.length === 0} onClick={saveAll}>Save {rows.length} set{rows.length === 1 ? '' : 's'}</button>
    </>
  )
}

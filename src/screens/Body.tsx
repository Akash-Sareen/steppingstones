// Units, height, weight and calorie settings. All reached from the menu; none of it is needed day to day.
import { useState } from 'react'
import { api } from '../lib'
import { Chevron, CloseIcon, Dropdown, MinusIcon, PlusIcon, Switch } from '../components/ui'
import { trendLine, WeightChart } from '../components/WeightChart'
import { ACTIVITY, ADULT, calorieInputs } from '../lib/calories'
import { addDays, diffDays, formatDay } from '../lib/dates'
import {
  changeText, heightText, stepsFromHeight, toKg, walkUnit, WALK_UNITS, WEIGHT_UNITS, weightNumber, weightText,
} from '../lib/units'
import type { Activity, Body, BodySettings, HeightUnitId, Sex, WalkUnitId, WeightUnitId } from '../types'
import { useApp } from '../store'
import type { Page } from './Menu'

type Go = (p: Page) => void

/** Run a change and keep the answer. Says what went wrong if it did. */
function useBodySave() {
  const { setBody, showToast } = useApp()
  const run = async (fn: () => Promise<Body>) => {
    try { setBody(await fn()); return true } catch (e) { showToast((e as Error).message); return false }
  }
  return { run, set: (patch: Partial<BodySettings>) => run(() => api.saveBody(patch)) }
}

function Pills<T extends string>({ label, value, options, onPick }: {
  label: string; value: T | null; options: [T, string][]; onPick: (v: T) => void
}) {
  return (
    <div className="seg" role="group" aria-label={label} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map(([id, name]) => <button key={id} aria-pressed={value === id} onClick={() => onPick(id)}>{name}</button>)}
    </div>
  )
}

function Stepper({ text, label, onType, onStep, readOnly }: {
  text: string; label: string; onType: (t: string) => void; onStep: (dir: 1 | -1) => void; readOnly?: boolean
}) {
  return (
    <div className={'step ' + (readOnly ? 'words' : 'smaller')}>
      <button onClick={() => onStep(-1)} aria-label="Less"><MinusIcon /></button>
      <input value={text} readOnly={readOnly} inputMode="decimal" aria-label={label} onChange={(e) => onType(e.target.value)} />
      <button onClick={() => onStep(1)} aria-label="More"><PlusIcon /></button>
    </div>
  )
}

const Row = ({ name, value, onClick }: { name: string; value: string; onClick: () => void }) => (
  <button className="menurow" onClick={onClick}>
    <span className="grow">{name}</span><span className="value2">{value}</span><Chevron />
  </button>
)

const num = (t: string) => Number(t.trim().replace(',', '.'))

export function UnitsPage({ go }: { go: Go }) {
  const { body, walk } = useApp()
  const { set } = useBodySave()
  const s = body.settings
  const km = walk.unit === 'steps' ? (1000 / walk.per).toFixed(2) : ''
  return (
    <>
      <div className="group">
        <b>Walking</b>
        <Pills<WalkUnitId> label="Walking unit" value={s.walk_unit} onPick={(v) => void set({ walk_unit: v })}
          options={(Object.keys(WALK_UNITS) as WalkUnitId[]).map((id) => [id, WALK_UNITS[id].name])} />
        <p className="muted small">
          {walk.unit === 'steps' ? `Count walks you set out on, not your phone's total for the day. 1,000 steps is about ${km} km.` : 'Friends see it in their own unit.'}
        </p>
        {walk.unit === 'steps' && (
          <button className="subrow" onClick={() => go('stride')}>
            <span className="grow">Match it to my steps</span>
            <span className="value2">{s.steps_per_km ? `${s.steps_per_km.toLocaleString('en-GB')} a km` : s.height_cm ? 'From height' : 'Typical'}</span>
            <Chevron />
          </button>
        )}
      </div>
      <div className="group">
        <b>Weight</b>
        <Pills<WeightUnitId> label="Weight unit" value={s.weight_unit} onPick={(v) => void set({ weight_unit: v })}
          options={(Object.keys(WEIGHT_UNITS) as WeightUnitId[]).map((id) => [id, WEIGHT_UNITS[id].name])} />
      </div>
      <div className="group">
        <b>Height</b>
        <Pills<HeightUnitId> label="Height unit" value={s.height_unit} onPick={(v) => void set({ height_unit: v })} options={[['cm', 'cm'], ['ft', 'ft in']]} />
      </div>
    </>
  )
}

export function StridePage({ go }: { go: Go }) {
  const { body, showToast } = useApp()
  const { set } = useBodySave()
  const s = body.settings
  const [text, setText] = useState(() => String(s.steps_per_km ?? Math.round(walkUnit({ ...s, walk_unit: 'steps' }).per / 10) * 10))

  async function save(value: number | null) {
    if (value !== null && !(value >= 500 && value <= 4000)) return showToast('Check that number')
    if (await set({ steps_per_km: value })) { showToast('Saved'); go('units') }
  }
  return (
    <>
      <p className="muted">Walk a distance you know, then enter the steps your phone counted for 1 km.</p>
      <Stepper text={text} label="Steps in 1 km" onType={setText}
        onStep={(d) => setText(String(Math.max(500, Math.min(4000, (num(text) || stepsFromHeight(s.height_cm)) + d * 10))))} />
      <p className="unit">steps in 1 km</p>
      <button className="wide main" onClick={() => void save(Math.round(num(text)))}>Save</button>
      <button className="textrow muted" onClick={() => void save(null)}>Work it out from my height</button>
    </>
  )
}

const RANGES: { value: string; label: string; days: number }[] = [
  { value: '1m', label: '1 month', days: 31 }, { value: '3m', label: '3 months', days: 92 }, { value: '1y', label: '1 year', days: 366 },
]

export function BodyPage({ go }: { go: Go }) {
  const { body, today } = useApp()
  const [range, setRange] = useState('3m')
  const [picked, setPicked] = useState<string | null>(null)
  const { settings: s, weights } = body
  const unit = s.weight_unit
  const { days, label: rangeName } = RANGES.find((r) => r.value === range)!
  const latest = weights.at(-1)
  const chosen = weights.find((w) => w.date === picked)

  const trend = trendLine(weights).filter((w) => diffDays(today, w.date) <= days)
  const move = trend.length > 1 ? trend[trend.length - 1].kg - trend[0].kg : 0
  const line = trend.length === 0 ? `Nothing in the last ${rangeName}`
    : trend.length === 1 ? 'Add another and the trend starts'
    : Math.abs(move) < 0.2 ? `Steady over ${rangeName}`
    : `Trend is ${move < 0 ? 'down' : 'up'} ${changeText(Math.abs(move), unit)} in ${rangeName}`

  return (
    <>
      {latest ? (
        <>
          <div className="headline">
            <p className="big figure">{weightText((chosen ?? latest).kg, unit)}</p>
            <span className="muted"><Dropdown label="Time shown" value={range} options={RANGES} onChange={(v) => { setRange(v); setPicked(null) }} /></span>
          </div>
          <p className="muted" role="status">{chosen ? formatDay(chosen.date, { weekday: 'long', day: 'numeric', month: 'long' }) : line}</p>
          <WeightChart weights={weights} days={days} today={today} unit={unit} picked={picked} onPick={setPicked}
            label={`Weight over ${rangeName}. ${line}. Latest ${weightText(latest.kg, unit)}.`} />
        </>
      ) : (
        <p className="muted">Add your weight now and then and the trend shows up here. Once a week is plenty.</p>
      )}
      <button className="wide main" onClick={() => go('weigh')}>Add weight</button>
      <div className="list">
        <Row name="Height" value={s.height_cm ? heightText(s.height_cm, s.height_unit) : 'Add'} onClick={() => go('height')} />
        {latest && <Row name="Past weights" value={String(weights.length)} onClick={() => go('entries')} />}
        <Row name="Calories" value={s.calories_on ? 'On' : 'Off'} onClick={() => go('calories')} />
      </div>
      <p className="muted small foot">Only you can see this. Friends never do.</p>
    </>
  )
}

export function WeighPage({ go }: { go: Go }) {
  const { body, today, showToast } = useApp()
  const { run } = useBodySave()
  const unit = body.settings.weight_unit
  const [text, setText] = useState(() => weightNumber(body.weights.at(-1)?.kg ?? 70, unit).toFixed(1))
  const [day, setDay] = useState<'today' | 'yesterday'>('today')
  const [busy, setBusy] = useState(false)
  const value = num(text)
  const kg = toKg(value, unit)

  async function save() {
    if (!(kg >= 20 && kg <= 400)) return showToast('Check that number')
    const date = day === 'today' ? today : addDays(today, -1)
    const before = body.weights.find((w) => w.date === date)
    setBusy(true)
    const ok = await run(() => api.saveWeight(date, Math.round(kg * 100) / 100))
    setBusy(false)
    if (!ok) return
    showToast(`${weightText(kg, unit)} saved`, () => void run(() => (before ? api.saveWeight(date, before.kg) : api.deleteWeight(date))))
    go('body')
  }
  return (
    <>
      <Stepper text={text} label={`Weight in ${WEIGHT_UNITS[unit].long}`} onType={setText}
        onStep={(d) => setText(Math.max(0, (Number.isFinite(value) ? value : 0) + d * WEIGHT_UNITS[unit].inc).toFixed(1))} />
      <p className="unit">{unit === 'st' && kg > 0 ? `pounds (${weightText(kg, unit)})` : WEIGHT_UNITS[unit].long}</p>
      <button className="wide main" disabled={busy} onClick={() => void save()}>Save weight</button>
      <div className="logbar">
        <Dropdown label="Day" value={day} options={[{ value: 'today', label: 'Today' }, { value: 'yesterday', label: 'Yesterday' }]} onChange={setDay} />
      </div>
    </>
  )
}

export function HeightPage({ go }: { go: Go }) {
  const { body, showToast } = useApp()
  const { set } = useBodySave()
  const unit = body.settings.height_unit
  const [text, setText] = useState(() => String(body.settings.height_cm ?? 170))
  const cm = num(text)

  async function save() {
    const h = Math.round(cm)
    if (!(h >= 100 && h <= 250)) return showToast('Check that number')
    if (await set({ height_cm: h })) { showToast('Height saved'); go('body') }
  }
  // in feet and inches the buttons move by one inch
  const step = (d: 1 | -1) => setText(String(+Math.max(100, Math.min(250, (Number.isFinite(cm) ? cm : 170) + d * (unit === 'cm' ? 1 : 2.54))).toFixed(2)))
  return (
    <>
      <Stepper text={unit === 'cm' ? text : heightText(cm, unit)} label="Height" readOnly={unit === 'ft'} onType={setText} onStep={step} />
      <p className="unit">{unit === 'cm' ? 'cm' : 'feet and inches'}</p>
      <button className="wide main" onClick={() => void save()}>Save height</button>
    </>
  )
}

export function EntriesPage() {
  const { body, today, showToast } = useApp()
  const { run } = useBodySave()
  const unit = body.settings.weight_unit
  if (!body.weights.length) return <p className="muted">No weights yet.</p>
  return (
    <div className="list">
      {[...body.weights].reverse().map((w) => {
        const day = w.date === today ? 'Today' : formatDay(w.date, { weekday: 'short', day: 'numeric', month: 'short', ...(w.date.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) })
        return (
          <div className="item entry" key={w.date}>
            <span className="grow muted">{day}</span>
            <b>{weightText(w.kg, unit)}</b>
            <button className="icon" aria-label={`Remove ${weightText(w.kg, unit)}, ${day}`} onClick={async () => {
              if (await run(() => api.deleteWeight(w.date))) showToast('Removed', () => void run(() => api.saveWeight(w.date, w.kg)))
            }}><CloseIcon size={12} /></button>
          </div>
        )
      })}
    </div>
  )
}

export function CalorieSettingsPage() {
  const { body, today, showToast } = useApp()
  const { set } = useBodySave()
  const s = body.settings
  const year = +today.slice(0, 4)
  const [born, setBorn] = useState(s.birth_year ? String(s.birth_year) : '')
  const { missing } = calorieInputs(s, body.weights, year)

  function saveBorn() {
    const y = born.trim() ? Number(born) : null
    if (y !== null && !(Number.isInteger(y) && y >= 1900 && y <= year - ADULT)) return showToast('Check the year. The estimate is for adults only.')
    if (y !== s.birth_year) void set({ birth_year: y })
  }
  return (
    <>
      <div className="setting">
        <span className="grow">Show calories on Today</span>
        <Switch on={s.calories_on} label="Show calories on Today" set={(v) => void set({ calories_on: v })} />
      </div>
      <label className="setting">
        <span className="grow">Year of birth</span>
        <input className="field year" type="text" inputMode="numeric" maxLength={4} value={born} onBlur={saveBorn}
          onChange={(e) => setBorn(e.target.value.replace(/\D/g, ''))} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
      </label>
      <div className="group">
        <b>Sex, for the formula</b>
        <Pills<Sex> label="Sex, for the formula" value={s.sex} onPick={(v) => void set({ sex: v })} options={[['female', 'Female'], ['male', 'Male']]} />
      </div>
      <div className="group">
        <b>A normal day, without workouts</b>
        <Pills<Activity> label="A normal day, without workouts" value={s.activity} onPick={(v) => void set({ activity: v })}
          options={(Object.keys(ACTIVITY) as Activity[]).map((id) => [id, ACTIVITY[id].name])} />
      </div>
      {s.calories_on && missing.length > 0 && <p className="note" role="status">To show the estimate, add your {missing.length > 1 ? `${missing.slice(0, -1).join(', ')} and ${missing.at(-1)}` : missing[0]}.</p>}
      <p className="muted small foot">Uses your height and latest weight. It is an estimate, so read it as a rough guide.</p>
    </>
  )
}

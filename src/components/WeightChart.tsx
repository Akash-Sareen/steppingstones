import { diffDays, formatDay } from '../lib/dates'
import { weightNumber, weightText } from '../lib/units'
import type { Weight, WeightUnitId } from '../types'

/** Each reading pulls the trend part of the way towards it, more after a longer gap. */
export function trendLine(weights: Weight[]): Weight[] {
  let k = 0, last = ''
  return weights.map((w) => {
    k = last ? k + (w.kg - k) * (1 - Math.exp(-diffDays(w.date, last) / 8)) : w.kg
    last = w.date
    return { date: w.date, kg: k }
  })
}

const W = 342, PLOT = 302

export function WeightChart({ weights, days, today, unit, picked, onPick, label }: {
  weights: Weight[]; days: number; today: string; unit: WeightUnitId; picked: string | null; onPick: (date: string | null) => void; label: string
}) {
  const seen = weights.filter((w) => diffDays(today, w.date) <= days)
  if (!seen.length) return null
  const trend = trendLine(weights).filter((w) => diffDays(today, w.date) <= days)
  const values = seen.map((w) => weightNumber(w.kg, unit))
  const spread = Math.max(1, Math.max(...values) - Math.min(...values))
  const step = (unit === 'kg' ? [0.5, 1, 2, 5, 10] : [1, 2, 5, 10, 20]).find((x) => spread / x <= 3) ?? 50
  const lo = Math.floor(Math.min(...values) / step) * step
  const hi = Math.max(lo + step, Math.ceil(Math.max(...values) / step) * step)
  const far = Math.max(1, diffDays(today, seen[0].date))
  const y = (v: number) => 150 - ((v - lo) / (hi - lo)) * 138
  const x = (date: string) => 8 + (1 - diffDays(today, date) / far) * 286
  const at = (w: Weight) => `${x(w.date).toFixed(1)} ${y(weightNumber(w.kg, unit)).toFixed(1)}`
  const ticks: number[] = []
  for (let v = lo; v <= hi + 0.001; v += step) ticks.push(v)
  const marked = seen.find((w) => w.date === picked) ?? seen[seen.length - 1]
  const short = (date: string) => formatDay(date, { day: 'numeric', month: 'short', ...(days > 100 ? { year: 'numeric' } : {}) })

  return (
    <div className="chart">
      <div className="plot">
        <svg viewBox={`0 0 ${W} 172`} role="img" aria-label={label}>
          <path className="grid" d={ticks.map((v) => `M0 ${y(v).toFixed(1)}H${PLOT}`).join('')} />
          <path className="dots" d={seen.map((w) => `M${at(w)}h0.01`).join('')} />
          <path className="trend" d={trend.map((w, i) => (i ? 'L' : 'M') + at(w)).join('')} />
          <path className="mark" d={`M${at(marked)}h0.01`} />
        </svg>
        {ticks.map((v) => (
          <span key={v} aria-hidden="true" style={{ top: `${((y(v) - 8) / 172) * 100}%` }}>
            {unit === 'st' ? `${Math.floor(v / 14)}st ${Math.round(v % 14)}` : +v.toFixed(1)}
          </span>
        ))}
        {seen.map((w, i) => {
          const a = i ? (x(seen[i - 1].date) + x(w.date)) / 2 : 0
          const b = i < seen.length - 1 ? (x(w.date) + x(seen[i + 1].date)) / 2 : PLOT
          return (
            <button key={w.date} style={{ left: `${(a / W) * 100}%`, width: `${((b - a) / W) * 100}%` }}
              aria-label={`${short(w.date)}, ${weightText(w.kg, unit)}`} onClick={() => onPick(picked === w.date ? null : w.date)} />
          )
        })}
      </div>
      <div className="ends"><span>{short(seen[0].date)}</span><span>{seen[seen.length - 1].date === today ? 'Today' : short(seen[seen.length - 1].date)}</span></div>
    </div>
  )
}

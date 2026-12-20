import { useEffect, useRef, useState } from 'react'
import type { PileSpec, SceneData, SceneEvent, StoneSpec } from './cairn3d'
import { EX, GREY } from '../lib/exercises'

interface Props {
  data: SceneData
  event: { type: SceneEvent; n: number }
  label: string
  onTip: (s: StoneSpec | null) => void
}

const prefersDark = () => matchMedia('(prefers-color-scheme: dark)').matches
const colorOf = (k: StoneSpec['kind']) => (k === 'gem' ? 'var(--gem)' : k === 'grey' ? GREY : EX[k].color)

function webglOk(): boolean {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch { return false }
}

/** The scene behind the panel: 3D when the phone can do it, a flat drawing of the same pile when not. */
export function SceneHost({ data, event, label, onTip }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const cv = useRef<HTMLCanvasElement>(null)
  const labs = useRef<HTMLDivElement>(null)
  const engine = useRef<import('./cairn3d').Cairn3D | null>(null)
  const latest = useRef({ data, event })
  const seen = useRef({ n: -1, mode: '' as string })
  const [flat, setFlat] = useState(() => !webglOk())
  latest.current = { data, event }

  const apply = () => {
    const e = engine.current
    if (!e) return
    const { data, event } = latest.current
    let ev: SceneEvent = 'set'
    if (event.n !== seen.current.n && seen.current.n !== -1) ev = event.type
    else if (seen.current.mode && seen.current.mode !== data.mode) ev = 'tab'
    seen.current = { n: event.n, mode: data.mode }
    e.set(data, ev, prefersDark())
  }

  // start the 3D after first paint, so logging never waits for it
  useEffect(() => {
    if (flat) return
    let dead = false
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    import('./cairn3d')
      .then(({ Cairn3D }) => {
        if (dead || !host.current || !cv.current || !labs.current) return
        const c = new Cairn3D(host.current, cv.current, labs.current, { reduced, onTap: onTip })
        c.onLost = () => setFlat(true)
        engine.current = c
        apply()
      })
      .catch(() => setFlat(true))
    return () => { dead = true; engine.current?.dispose(); engine.current = null }
  }, [flat]) // eslint-disable-line react-hooks/exhaustive-deps

  const key = JSON.stringify(data)
  useEffect(() => { apply() }, [key, event.n]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const m = matchMedia('(prefers-color-scheme: dark)')
    const f = () => apply()
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="scene-inner" ref={host} style={{ position: 'absolute', inset: 0 }}>
      <svg viewBox="0 0 390 390" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <circle cx="74" cy="246" r="25" fill="light-dark(#fff4dc,#f3ecff)" />
        <path d="M0 262 46 226 74 240 128 182 168 222 206 196 262 246 310 208 390 258V390H0Z" fill="light-dark(#eb8f7a,#3d2a6b)" />
        <path d="M128 182 168 222 206 196 262 246 310 208 390 258V390H206L150 250Z" fill="light-dark(#dd7c70,#34235f)" />
        <path d="M0 300 60 268 112 290 190 250 252 292 322 262 390 296V390H0Z" fill="light-dark(#b85c69,#281a4d)" />
        <path d="M0 330Q90 296 190 322T390 312V390H0Z" fill="light-dark(#86465f,#1d133d)" />
      </svg>
      {flat ? (
        <Flat data={data} label={label} />
      ) : (
        <>
          <canvas ref={cv} role="img" aria-label={label} />
          <div ref={labs} />
        </>
      )}
    </div>
  )
}

function bar(s: StoneSpec) {
  const w = s.kind === 'plank' ? 120 : s.kind === 'gem' ? 80 : 96
  return <i key={s.id} style={{ width: w, height: 10 + s.points * 0.22, background: colorOf(s.kind) }} />
}

/** The same pile as flat bars, for phones that cannot run 3D. */
function Flat({ data, label }: { data: SceneData; label: string }) {
  if (data.mode === 'today') return <div className="flat" role="img" aria-label={label}>{data.stones.map(bar)}</div>
  if (data.mode === 'me') {
    return (
      <div className="flatrow" role="img" aria-label={label}>
        {[0, 1, 2, 3].map((i) => <div key={i}><i style={{ height: 26, background: i < data.gems ? 'var(--gem)' : GREY, opacity: i < data.gems ? 1 : 0.4 }} /></div>)}
      </div>
    )
  }
  return (
    <div className="flatrow" role="img" aria-label={label}>
      {data.piles.map((p: PileSpec) => (
        <div key={p.key}>
          {p.stones.map((s) => <i key={s.id} style={{ height: 6 + s.points * 0.16, background: colorOf(s.kind) }} />)}
          <span>{p.name}<br />{p.sub}</span>
        </div>
      ))}
    </div>
  )
}

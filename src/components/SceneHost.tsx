import { useEffect, useRef, useState } from 'react'
import type { PileSpec, SceneData, SceneEvent, StoneSpec } from './cairn3d'
import { EX, GREY } from '../lib/exercises'
import { THEMES, useTheme } from '../lib/theme'

interface Props {
  data: SceneData
  event: { type: SceneEvent; n: number }
  label: string
  onTip: (s: StoneSpec | null) => void
}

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
  const { shown } = useTheme()
  const latest = useRef({ data, event, shown })
  const seen = useRef({ n: -1, mode: '' as string })
  const [flat, setFlat] = useState(() => !webglOk())
  latest.current = { data, event, shown }

  const apply = () => {
    const e = engine.current
    if (!e) return
    const { data, event, shown } = latest.current
    let ev: SceneEvent = 'set'
    if (event.n !== seen.current.n && seen.current.n !== -1) ev = event.type
    else if (seen.current.mode && seen.current.mode !== data.mode) ev = 'tab'
    seen.current = { n: event.n, mode: data.mode }
    e.set(data, ev, THEMES[shown].scene)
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
  useEffect(() => { apply() }, [key, event.n, shown]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="scene-inner" ref={host} style={{ position: 'absolute', inset: 0 }}>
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
  return (
    <div className="flatrow" role="img" aria-label={label}>
      {data.piles.map((p: PileSpec) => (
        <div key={p.key}>
          {p.stones.map((s) => <i key={s.id} style={{ height: 6 + s.points * 0.16, background: colorOf(s.kind) }} />)}
          <span>{p.name}</span>
        </div>
      ))}
    </div>
  )
}

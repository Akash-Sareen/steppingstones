import { useEffect, useRef, useState } from 'react'
import type { PileSpec, SceneData, SceneEvent, StoneSpec } from './cairn3d'
import { D } from './StoneIcon'
import { lookOf } from '../lib/look'
import { THEMES, useTheme } from '../lib/theme'

interface Props {
  data: SceneData
  event: { type: SceneEvent; n: number }
  label: string
  onTip: (s: StoneSpec | null) => void
}

function webglOk(): boolean {
  try {
    const c = document.createElement('canvas')
    const gl = c.getContext('webgl2')
    gl?.getExtension('WEBGL_lose_context')?.loseContext() // phones allow only a few at once
    return !!gl
  } catch { return false }
}

const RELOADED = 'ss-3d-reloaded'
const MAX_QUICK_LOSSES = 3

/** An update can remove the 3D file this page asks for. One reload fetches the current app. */
function reloadOnce(): boolean {
  try {
    if (!navigator.onLine || sessionStorage.getItem(RELOADED)) return false
    sessionStorage.setItem(RELOADED, '1')
  } catch { return false }
  location.reload()
  return true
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
  const [attempt, setAttempt] = useState(0) // a new number means a new canvas
  const losses = useRef({ quick: 0, waiting: false })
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
        const started = Date.now()
        // phones take the graphics away from apps in the background, so start again when this one is back in view
        c.onLost = () => {
          losses.current.quick = Date.now() - started < 10000 && !document.hidden ? losses.current.quick + 1 : 0
          if (losses.current.quick >= MAX_QUICK_LOSSES) setFlat(true)
          else if (document.hidden) losses.current.waiting = true
          else setAttempt((n) => n + 1)
        }
        engine.current = c
        seen.current = { n: -1, mode: '' }
        apply()
        try { sessionStorage.removeItem(RELOADED) } catch { /* storage blocked */ }
      })
      .catch(() => { if (!dead && !reloadOnce()) setFlat(true) })
    return () => { dead = true; engine.current?.dispose(); engine.current = null }
  }, [flat, attempt]) // eslint-disable-line react-hooks/exhaustive-deps

  // coming back to the app is a fresh chance for 3D, whatever went wrong before
  useEffect(() => {
    const back = () => {
      if (document.hidden) return
      if (losses.current.waiting) { losses.current.waiting = false; setAttempt((n) => n + 1) }
      setFlat((f) => { if (f) losses.current.quick = 0; return f && !webglOk() })
    }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [])

  const key = JSON.stringify(data)
  useEffect(() => { apply() }, [key, event.n, shown]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="scene-inner" ref={host} style={{ position: 'absolute', inset: 0 }}>
      {flat ? (
        <Flat data={data} label={label} />
      ) : (
        <>
          <canvas key={attempt} ref={cv} role="img" aria-label={label} />
          <div ref={labs} />
        </>
      )}
    </div>
  )
}

const vary = (n: number) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x) }

/** The pattern painted on a flat stone, to match the 3D ones. */
function Paint({ id }: { id: number }) {
  const { color, pattern } = lookOf(id)
  const pale = color === '#e2d3b8' ? '#6a4a48' : '#f6e9da'
  const v = (n: number, k: number) => vary(id + n) * k
  const line = (y: number, w: number, o = 0.75) => (
    <path key={`${y}-${w}`} d={`M-1 ${y + v(0, 4)}C10 ${y - 3 + v(1, 6)} 20 ${y + 5 - v(2, 5)} 41 ${y + v(3, 5)}`} fill="none" stroke={pale} strokeWidth={w} opacity={o} />
  )
  if (pattern === 'vein') return line(8, 1.4)
  if (pattern === 'bands') return <>{[1, 6, 11, 16].map((y) => line(y, 1.7, 0.5))}</>
  if (pattern === 'marble') return <>{line(4, 0.8)}{line(12, 0.6)}<path d={`M${8 + v(4, 8)} 0L${16 + v(5, 10)} 23M${26 + v(6, 6)} 0L${22 + v(7, 8)} 23`} stroke={pale} strokeWidth=".6" opacity=".7" /></>
  if (pattern === 'spots') return <>{[0, 1, 2, 3, 4, 5].map((i) => <ellipse key={i} cx={4 + i * 6.4 + v(i + 0.1, 3)} cy={5 + v(i + 0.2, 13)} rx={1.6 + v(i + 0.3, 1.2)} ry={1.8 + v(i + 0.4, 1.4)} fill={pale} opacity=".65" />)}</>
  return null
}

/** A pile drawn without 3D: the same shapes, colours, patterns, lit from the left. */
function Pile({ stones, size }: { stones: StoneSpec[]; size: number }) {
  let y = 0
  const placed = stones.map((s, i) => {
    const h = 15 + (Math.min(100, s.points) / 100) * 15
    const w = (s.kind === 'plank' ? 96 : s.kind === 'gem' ? 66 : 84) * (1.1 - 0.03 * i)
    y += h * 0.84
    return { s, w, h, x: (vary(s.id) - 0.5) * 9, top: -y }
  })
  const tall = y + 14
  return (
    <svg className="pile" viewBox={`-60 ${-tall} 120 ${tall + 6}`} style={{ aspectRatio: `120 / ${tall + 6}`, height: `min(100%, ${(tall + 6) * size}px)` }} aria-hidden="true">
      <ellipse cx="14" cy="0" rx="46" ry="5" fill="var(--ink)" opacity=".16" />
      {placed.map(({ s, w, h, x, top }) => {
        const id = `st${s.id}`, look = lookOf(s.id)
        return (
          <g key={s.id} transform={`translate(${x - w / 2} ${top}) scale(${w / 40} ${h / 21})`}>
            <clipPath id={id}><path d={D[s.kind === 'grey' ? 'walk' : s.kind]} /></clipPath>
            <g clipPath={`url(#${id})`}>
              <rect width="40" height="23" fill={s.kind === 'gem' ? 'var(--gem)' : look.color} />
              {s.kind === 'gem' ? (
                <><path d="M12 3h16l3 8H9Z" fill="#fff" opacity=".4" /><path d="M9 11h22l-7 10h-9Z" fill="#000" opacity=".16" /></>
              ) : (
                <>
                  {Array.from({ length: 26 }, (_, i) => (
                    <ellipse key={i} cx={vary(s.id + i * 1.7) * 40} cy={vary(s.id + i * 2.9) * 23} rx={0.25 + vary(s.id + i) * 0.4} ry={0.35 + vary(s.id + i) * 0.5}
                      fill={i % 3 ? '#fff4e8' : '#1c1020'} opacity={i % 3 ? 0.55 : 0.35} />
                  ))}
                  <Paint id={s.id} />
                  <ellipse cx="13" cy="3" rx="17" ry="6" fill="#fff" opacity=".2" />
                  <path d="M0 15Q20 21 40 11V23H0Z" fill="#1c1020" opacity=".24" />
                </>
              )}
            </g>
          </g>
        )
      })}
    </svg>
  )
}

/** The backup for phones that cannot run 3D. */
function Flat({ data, label }: { data: SceneData; label: string }) {
  if (data.mode === 'today') return <div className="flat" role="img" aria-label={label}><Pile stones={data.stones} size={1.5} /></div>
  return (
    <div className="flatrow" role="img" aria-label={label}>
      {data.piles.map((p: PileSpec) => <div key={p.key}><span>{p.name}</span><Pile stones={p.stones} size={0.7} /></div>)}
    </div>
  )
}

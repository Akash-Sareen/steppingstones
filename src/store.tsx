import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { api } from './lib'
import type { NewSet } from './lib/api'
import { deviceTimeZone, localDate } from './lib/dates'
import { dayPoints } from './lib/scoring'
import { dequeue, enqueue, isNetworkError, queued } from './lib/queue'
import { syncPush } from './lib/push'
import { playSound, soundsOn } from './lib/sounds'
import { emptyBody, toKm, walkText, walkUnit, WALK_UNITS, type WalkUnit } from './lib/units'
import type { Board, Body, ExerciseId, ExerciseInfo, SessionInfo, SetRow, Status } from './types'
import { EX } from './lib/exercises'
import type { SceneEvent } from './components/cairn3d'

const CACHE = 'ss-status-cache'
const BODY_CACHE = 'ss-body-cache' // kept with its owner's ID, and removed at sign-out

export interface Toast { id: number; text: string; undo?: () => void }
export type Tab = 'today' | 'friends' | 'progress'

interface Ctx {
  session: SessionInfo | null | undefined
  status: Status | null
  loading: boolean
  online: boolean
  today: string
  sets: SetRow[]
  weights: ExerciseInfo[]
  streak: number
  gems: number
  board: Board | null
  body: Body
  setBody: (b: Body) => void
  walk: WalkUnit
  tab: Tab
  setTab: (t: Tab) => void
  toast: Toast | null
  showToast: (text: string, undo?: () => void) => void
  dismissToast: () => void
  event: { type: SceneEvent; n: number }
  fire: (t: SceneEvent) => void
  refresh: () => Promise<void>
  setStatus: (s: Status) => void
  loadBoard: (weekStart?: string) => Promise<void>
  signup: (name: string, avatar: string | null, tz: string) => Promise<void>
  logSet: (ex: ExerciseId, value: number, date?: string) => Promise<{ ok: boolean; id?: string; error?: string }>
  removeSet: (id: string) => Promise<boolean>
  lastValue: (ex: ExerciseId) => number
  setsFor: (date: string) => SetRow[]
}

const C = createContext<Ctx | null>(null)
export const useApp = () => {
  const c = useContext(C)
  if (!c) throw new Error('no store')
  return c
}

const readCache = (): Status | null => { try { return JSON.parse(localStorage.getItem(CACHE) ?? 'null') } catch { return null } }

const readBody = (userId: string): Body | null => {
  try {
    const c = JSON.parse(localStorage.getItem(BODY_CACHE) ?? 'null')
    return c?.userId === userId ? (c.body as Body) : null
  } catch { return null }
}

export function Provider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionInfo | null | undefined>(undefined)
  const [status, setStatusRaw] = useState<Status | null>(() => readCache())
  const [loading, setLoading] = useState(true)
  const [online, setOnline] = useState(navigator.onLine)
  const [pending, setPending] = useState<NewSet[]>([])
  const [board, setBoard] = useState<Board | null>(null)
  const [tab, setTab] = useState<Tab>('today')
  const [toast, setToast] = useState<Toast | null>(null)
  const [event, setEvent] = useState<{ type: SceneEvent; n: number }>({ type: 'set', n: 0 })
  const [clock, setClock] = useState(Date.now())
  const [body, setBodyRaw] = useState<Body>(emptyBody)
  const userId = useRef<string | null>(null)
  const flushing = useRef(false)
  const toastTimer = useRef<number>(0)

  const fire = useCallback((type: SceneEvent) => setEvent((e) => ({ type, n: e.n + 1 })), [])
  const setStatus = useCallback((s: Status) => {
    setStatusRaw(s)
    try { localStorage.setItem(CACHE, JSON.stringify(s)) } catch { /* storage full */ }
  }, [])

  const setBody = useCallback((b: Body) => {
    if (!userId.current) return
    setBodyRaw(b)
    try { localStorage.setItem(BODY_CACHE, JSON.stringify({ userId: userId.current, body: b })) } catch { /* storage full */ }
  }, [])
  const refreshBody = useCallback(async () => {
    const asked = userId.current
    try {
      const b = await api.getBody()
      if (asked === userId.current) setBody(b)
    } catch { /* keep what this phone has */ }
  }, [setBody])
  const walk = useMemo(() => walkUnit(body.settings), [body.settings])

  const dismissToast = useCallback(() => { window.clearTimeout(toastTimer.current); setToast(null) }, [])
  const showToast = useCallback((text: string, undo?: () => void) => {
    window.clearTimeout(toastTimer.current)
    setToast({ id: Date.now(), text, undo })
    toastTimer.current = window.setTimeout(() => setToast(null), 5000)
  }, [])

  const tz = status?.profile?.timezone ?? deviceTimeZone()
  // the phone's clock moves the day on offline; a newer server day (or the demo's skipped day) wins if it is ahead
  const today = useMemo(() => {
    const t = localDate(clock, tz)
    const s = status?.today
    return s && s > t ? s : t
  }, [clock, tz, status?.today])

  const refresh = useCallback(async () => {
    try {
      const s = await api.getStatus()
      setStatus(s)
      setOnline(true)
    } catch (e) {
      if (isNetworkError(e)) setOnline(false)
    } finally {
      setLoading(false)
    }
  }, [setStatus])

  const loadBoard = useCallback(async (weekStart?: string) => {
    try { setBoard(await api.friends(weekStart)) } catch { /* shown as empty */ }
  }, [])

  // send anything that was logged with no signal
  const flush = useCallback(async () => {
    if (flushing.current) return
    flushing.current = true
    try {
      const items = await queued()
      setPending(items)
      let saved = 0
      for (const it of items) {
        try {
          await api.logSet(it)
          await dequeue(it.id)
          saved++
        } catch (e) {
          if (isNetworkError(e)) { setOnline(false); break }
          await dequeue(it.id) // the server refused it for good, so keep it from blocking the rest
          showToast(`One set could not be saved: ${(e as Error).message}`)
        }
      }
      setPending(await queued())
      if (saved) await refresh()
    } finally {
      flushing.current = false
    }
  }, [refresh, showToast])

  // sign-in state
  useEffect(() => {
    let off = () => {}
    api.getSession().then((s) => setSession(s))
    off = api.onAuthChange((s) => setSession(s))
    return off
  }, [])

  useEffect(() => {
    if (session === undefined) return
    if (!session) {
      userId.current = null
      setBodyRaw(emptyBody())
      try { localStorage.removeItem(BODY_CACHE) } catch { /* ignore */ }
      setLoading(false); setStatusRaw(null); return
    }
    userId.current = session.userId
    setBodyRaw(readBody(session.userId) ?? emptyBody())
    setLoading(true)
    queued().then(setPending)
    refresh().then(() => { void refreshBody(); return flush() })
    syncPush(api)
  }, [session?.userId]) // eslint-disable-line react-hooks/exhaustive-deps

  // come back to the app: catch up
  useEffect(() => {
    const wake = () => { setClock(Date.now()); if (session) { void flush(); void refresh(); void refreshBody() } }
    const vis = () => { if (!document.hidden) wake() }
    const on = () => { setOnline(true); wake() }
    const off = () => setOnline(false)
    document.addEventListener('visibilitychange', vis)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    const t = window.setInterval(() => setClock(Date.now()), 30000)
    return () => {
      document.removeEventListener('visibilitychange', vis)
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
      window.clearInterval(t)
    }
  }, [session, flush, refresh, refreshBody])

  // a new local day: fetch the new state
  const lastToday = useRef(today)
  useEffect(() => {
    if (lastToday.current !== today) { lastToday.current = today; if (session) void refresh() }
  }, [today, session, refresh])

  // a tapped notification opens the log screen
  useEffect(() => {
    const open = () => setTab('today')
    if (new URLSearchParams(location.search).get('log')) { open(); history.replaceState(null, '', location.pathname) }
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type === 'open-log') open()
      // a push arrived while the app is in view: play our own sound, and tell the service worker if we did
      if (e.data?.type === 'push') e.ports[0]?.postMessage(!document.hidden && soundsOn() && playSound(e.data.kind))
    }
    navigator.serviceWorker?.addEventListener('message', onMsg)
    return () => navigator.serviceWorker?.removeEventListener('message', onMsg)
  }, [])

  const weights = (status?.exercises ?? []) as ExerciseInfo[]

  // server sets plus anything still waiting to be sent
  const sets = useMemo<SetRow[]>(() => {
    const base = (status?.sets ?? []).filter((s) => !pending.some((p) => p.id === s.id))
    const extra: SetRow[] = pending.map((p, i) => ({
      id: p.id, exercise: p.exercise, value: p.value, local_date: p.local_date, set_no: 1000 + i, logged_at: new Date(0).toISOString(), pending: true,
    }))
    return [...base, ...extra]
  }, [status, pending])

  const setsFor = useCallback((date: string) => sets.filter((s) => s.local_date === date), [sets])

  const streak = useMemo(() => {
    if (!status?.streak) return 0
    const todaySets = sets.filter((s) => s.local_date === today)
    return status.streak.current + (todaySets.length > 0 && !status.streak.logged_today ? 1 : 0)
  }, [status, sets, today])

  const gems = status?.gems?.balance ?? 0

  const lastValue = useCallback((ex: ExerciseId) => {
    const mine = sets.filter((s) => s.exercise === ex)
    if (mine.length) return mine[mine.length - 1].value
    const saved = Number(localStorage.getItem('ss-last-' + ex))
    if (saved > 0) return saved
    return ex === 'walk' ? toKm(WALK_UNITS[walk.unit].def, walk) : EX[ex].def
  }, [sets, walk])

  const logSet = useCallback(async (ex: ExerciseId, value: number, date?: string) => {
    if (!status?.profile) return { ok: false, error: 'Not ready yet' }
    const w = weights.find((x) => x.id === ex)
    const v = ex === 'walk' ? Math.round(value * 1000) / 1000 : Math.round(value)
    if (!(v > 0)) return { ok: false, error: 'Enter an amount first' }
    const d = date ?? today
    const have = sets.filter((s) => s.exercise === ex && s.local_date === d).reduce((a, s) => a + s.value, 0)
    if (w && have + v > w.max_per_day) {
      const limit = ex === 'walk' ? walkText(w.max_per_day, walk) : `${w.max_per_day} ${w.unit}`
      return { ok: false, error: `That is over the daily limit of ${limit}` }
    }
    const item: NewSet = { id: crypto.randomUUID(), exercise: ex, value: v, local_date: d }
    const first = !sets.some((s) => s.local_date === d)
    try { localStorage.setItem('ss-last-' + ex, String(v)) } catch { /* ignore */ }
    await enqueue(item)
    setPending((p) => [...p, item])
    if (d === today) fire(first ? 'drop' : 'grow')
    void flush()
    return { ok: true, id: item.id }
  }, [status, weights, sets, today, fire, flush, walk])

  const removeSet = useCallback(async (id: string) => {
    const p = pending.find((x) => x.id === id)
    if (p) {
      await dequeue(id)
      setPending((l) => l.filter((x) => x.id !== id))
      fire('set')
      return true
    }
    try {
      await api.deleteSet(id)
      await refresh()
      fire('set')
      return true
    } catch (e) {
      showToast(isNetworkError(e) ? 'You are offline. Reconnect to change a saved set.' : (e as Error).message)
      return false
    }
  }, [pending, refresh, fire, showToast])

  const signup = useCallback(async (name: string, avatar: string | null, tzName: string) => {
    const s = await api.completeSignup(name, avatar, tzName)
    setStatus(s)
  }, [setStatus])

  const value: Ctx = {
    session, status, loading, online, today, sets, weights, streak, gems, board, body, setBody, walk, tab, setTab, toast, showToast, dismissToast, event, fire,
    refresh, setStatus, loadBoard, signup, logSet, removeSet, lastValue, setsFor,
  }
  return <C.Provider value={value}>{children}</C.Provider>
}

export { dayPoints }

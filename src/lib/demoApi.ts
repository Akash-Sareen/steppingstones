// Demo mode: the whole app on sample data kept in this phone's storage. Nothing is sent anywhere.
import type { Board, Body, DayResult, ExerciseId, Person, PersonDay, Prefs, Progress, SessionInfo, SetRow, Status } from '../types'
import { EXERCISE_IDS } from '../types'
import type { Api, NewSet, ProfilePatch } from './api'
import { addDays, deviceTimeZone, isoWeekday, localDate, mondayOf } from './dates'
import {
  balance, cancelPause, dayIsOpen, EngineState, GEM_CAP, grantWeekly, planPause, refundable, settle, signUp, streakNow, today,
} from './engine'
import { emptyBody } from './units'
import { dayPoints, topExercise, totalsFor } from './scoring'

const KEY = 'ss-demo-v1'
const DAY = 86400000

export const DEMO_WEIGHTS = [
  { id: 'walk', name: 'Walking', unit: 'km', points: 10, per_units: 1, max_per_day: 60 },
  { id: 'pushups', name: 'Push-ups', unit: 'reps', points: 0.5, per_units: 1, max_per_day: 1000 },
  { id: 'plank', name: 'Plank', unit: 'sec', points: 5, per_units: 60, max_per_day: 3600 },
  { id: 'squats', name: 'Squats', unit: 'reps', points: 0.4, per_units: 1, max_per_day: 1000 },
] as const

interface Demo {
  signedIn: boolean
  offsetDays: number
  profile: { name: string; avatar: string | null; share_totals: boolean } | null
  engine: EngineState
  schedule: Record<string, string>
  prefs: Prefs
  nudged: string[]
  pushOn: boolean
  body?: Body
}

const freshPrefs = (): Prefs => ({ tone: 'friendly', quiet_start: '22:00', quiet_end: '07:00', types_on: ['workout', 'risk', 'gem', 'nudge', 'weekly'] })
const fresh = (): Demo => ({
  signedIn: false, offsetDays: 0, profile: null, schedule: {}, prefs: freshPrefs(), nudged: [], pushOn: false,
  engine: { tz: deviceTimeZone(), joined_on: '', auto_protect: true, sets: [], days: [], ledger: [], pauses: [] },
})

function load(): Demo {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as Demo
  } catch { /* fall through */ }
  return fresh()
}
let db = load()
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)) } catch { /* storage full or blocked */ } }
const body = (): Body => (db.body ??= emptyBody())
const now = () => Date.now() + db.offsetDays * DAY
const uuid = () => crypto.randomUUID()

const W = DEMO_WEIGHTS as unknown as import('../types').ExerciseInfo[]

// A believable two weeks so the cairn has stones the first time you open it.
function seedHistory() {
  const e = db.engine
  const t = today(e, now())
  const plan: [ExerciseId, number][][] = [
    [['walk', 3.1]], [['pushups', 10], ['pushups', 10]], [['plank', 60], ['plank', 45]], [['walk', 2.4], ['squats', 12]],
    [['squats', 15], ['squats', 15]], [['walk', 5]], [['walk', 2.2]], [['pushups', 12], ['pushups', 10], ['pushups', 10]],
    [['plank', 90], ['plank', 60]], [['walk', 4]], [['squats', 15], ['squats', 15], ['walk', 1]], [['walk', 5.5]],
    [['pushups', 12], ['plank', 60]],
  ]
  e.joined_on = addDays(t, -plan.length)
  e.ledger = [{ change: 1, reason: 'signup', earned_on: e.joined_on, week_start: mondayOf(e.joined_on) }]
  plan.forEach((day, i) => {
    const d = addDays(e.joined_on, i)
    if (i === 6) return // a missed day that the sign-up gem covers
    day.forEach(([exercise, value], n) => e.sets.push({ id: uuid(), exercise, value, local_date: d, set_no: n + 1, logged_at: new Date(now() - (plan.length - i) * DAY).toISOString() }))
  })
  // gems come on Mondays
  let m = mondayOf(e.joined_on)
  while (m <= t) { m = addDays(m, 7); if (m <= t) grantWeekly(e, Date.parse(m + 'T09:00:00Z')) }
  settle(e, W, now())
}

function tick() {
  const e = db.engine
  if (!db.profile) return
  grantWeekly(e, now())
  settle(e, W, now())
}

function status(): Status {
  if (!db.profile) return { profile: null, server_time: new Date(now()).toISOString() } as unknown as Status
  tick()
  save()
  const e = db.engine
  const t = today(e, now())
  const cur = streakNow(e, now())
  const loggedToday = e.sets.some((s) => s.local_date === t)
  const pausedToday = e.pauses.includes(t)
  const y = addDays(t, -1)
  const best = Math.max(cur, ...e.days.map((d) => d.streak_after), 0)
  return {
    profile: {
      user_id: 'demo', display_name: db.profile.name, avatar_url: db.profile.avatar, timezone: e.tz, pending_tz: null,
      share_totals: db.profile.share_totals, auto_protect: e.auto_protect, joined_on: e.joined_on,
    },
    server_time: new Date(now()).toISOString(),
    today: t,
    yesterday_open: dayIsOpen(e, y, now()) && y >= e.joined_on,
    streak: {
      current: cur, longest: best, logged_today: loggedToday, paused_today: pausedToday,
      at_risk: cur > 0 && !loggedToday && !pausedToday,
      yesterday_rescue: y >= e.joined_on && dayIsOpen(e, y, now()) && !e.sets.some((s) => s.local_date === y) && !e.pauses.includes(y)
        && !(e.auto_protect && balance(e) >= 1),
    },
    gems: { balance: balance(e) + refundable(e), cap: GEM_CAP },
    sets: e.sets.filter((s) => s.local_date >= y).sort((a, b) => a.logged_at.localeCompare(b.logged_at)),
    days: e.days.filter((d) => d.date >= addDays(t, -120)),
    pauses: [...e.pauses],
    exercises: W,
    schedule: Object.entries(db.schedule).map(([k, v]) => ({ weekday: +k, time: v })).sort((a, b) => a.weekday - b.weekday),
    prefs: db.prefs,
    push_devices: db.pushOn ? 1 : 0,
    friend_count: FRIENDS.length,
  }
}

// Three pretend friends. Their weeks are generated from the date, so they look different each week.
const FRIENDS = [
  { id: 'f1', name: 'Asha', base: 62, streak: 21, hide: false },
  { id: 'f2', name: 'Ravi', base: 40, streak: 4, hide: false },
  { id: 'f3', name: 'Meera', base: 34, streak: 9, hide: true },
]
function seeded(n: number) { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x) }
function friendDay(f: (typeof FRIENDS)[number], date: string, idx: number): PersonDay | null {
  const k = Math.abs(Math.round(Date.parse(date + 'T00:00:00Z') / DAY)) + idx * 31
  if (seeded(k) < 0.2) return null
  const top = EXERCISE_IDS[Math.floor(seeded(k + 1) * 4)]
  const pts = Math.round(f.base * (0.5 + seeded(k + 2)))
  const rate = DEMO_WEIGHTS.find((w) => w.id === top)!
  const amountVal = (pts * 0.8 / rate.points) * rate.per_units
  return { date, points: Math.min(100, pts), top: f.hide ? null : top, totals: f.hide ? null : { [top]: Math.round(amountVal * 10) / 10 } }
}

function board(weekStart?: string): Board {
  const e = db.engine
  const t = today(e, now())
  const ws = weekStart ? mondayOf(weekStart) : mondayOf(t)
  const mine: PersonDay[] = []
  for (let i = 0; i < 7; i++) {
    const d = addDays(ws, i)
    if (d > t) break
    const sets = e.sets.filter((s) => s.local_date === d)
    mine.push({ date: d, points: dayPoints(sets, W), top: topExercise(sets, W), totals: totalsFor(sets) })
  }
  const me: Person = {
    user_id: 'demo', display_name: db.profile?.name ?? 'You', avatar_url: db.profile?.avatar ?? null, me: true,
    streak: streakNow(e, now()), points: 0, active_days: 0, days: mine, logged_today: e.sets.some((s) => s.local_date === t),
    nudged_today: false, shares_totals: db.profile?.share_totals ?? true,
  }
  const others: Person[] = FRIENDS.map((f) => {
    const days: PersonDay[] = []
    for (let i = 0; i < 7; i++) {
      const d = addDays(ws, i)
      if (d > t) break
      // today only shows for friends who have "logged"
      const fd = friendDay(f, d, f.id.charCodeAt(1))
      if (fd && (d < t || isoWeekday(d) % 2 === 0)) days.push(fd)
    }
    return {
      user_id: f.id, display_name: f.name, avatar_url: null, me: false, streak: f.streak, points: 0, active_days: 0, days,
      logged_today: days.some((d) => d.date === t), nudged_today: db.nudged.includes(f.id + t), shares_totals: !f.hide,
    }
  })
  const people = [me, ...others].map((p) => ({
    ...p,
    points: Math.round(p.days.reduce((a, d) => a + d.points, 0) * 10) / 10,
    active_days: p.days.filter((d) => d.points > 0).length,
  }))
  people.sort((a, b) => b.points - a.points || b.active_days - a.active_days || a.display_name.localeCompare(b.display_name))
  return { week_start: ws, final: now() >= Date.parse(addDays(ws, 8) + 'T00:00:00Z'), people }
}

function fail(msg: string): never { throw new Error(msg) }

export function createDemoApi(): Api {
  const listeners = new Set<(s: SessionInfo | null) => void>()
  const session = (): SessionInfo | null => (db.signedIn ? { userId: 'demo', email: 'demo@example.com', name: 'Demo', avatar: null } : null)
  const emit = () => listeners.forEach((l) => l(session()))

  return {
    mode: 'demo',
    demo: {
      async nextDay() { db.offsetDays++; tick(); save() },
      async reset() { db = fresh(); save(); emit() },
    },
    async getSession() { return session() },
    onAuthChange(cb) { listeners.add(cb); return () => listeners.delete(cb) },
    async signInWithGoogle() { db.signedIn = true; save(); emit() },
    async signOut() { db.signedIn = false; save(); emit() },

    async getStatus() { return status() },
    async completeSignup(name, avatar, tz) {
      if (!db.profile) {
        db.profile = { name: name.trim().slice(0, 30), avatar, share_totals: true }
        db.engine.tz = tz
        seedHistory()
        db.schedule = {}
        save()
      }
      return status()
    },
    async saveProfile(p: ProfilePatch) {
      if (!db.profile) fail('Finish sign-up first')
      if (p.name && p.name.trim()) db.profile.name = p.name.trim().slice(0, 30)
      if (p.avatar !== undefined) db.profile.avatar = p.avatar || null
      if (p.shareTotals !== undefined) db.profile.share_totals = p.shareTotals
      if (p.autoProtect !== undefined) db.engine.auto_protect = p.autoProtect
      if (p.tz) db.engine.tz = p.tz
      save()
      return status()
    },

    async logSet(s: NewSet) {
      const e = db.engine
      if (e.sets.some((x) => x.id === s.id)) return
      if (!dayIsOpen(e, s.local_date, now())) fail('That day is closed. Only today, and yesterday until noon, can be changed.')
      const w = W.find((x) => x.id === s.exercise) ?? fail('Unknown exercise')
      const v = s.exercise === 'walk' ? Math.round(s.value * 1000) / 1000 : Math.round(s.value)
      if (!(v > 0)) fail('Enter an amount above zero')
      const total = e.sets.filter((x) => x.exercise === s.exercise && x.local_date === s.local_date).reduce((a, x) => a + x.value, 0)
      if (total + v > w.max_per_day) fail(`That is over the daily limit of ${w.max_per_day} ${w.unit}`)
      const row: SetRow = { id: s.id, exercise: s.exercise, value: v, local_date: s.local_date, set_no: e.sets.filter((x) => x.exercise === s.exercise && x.local_date === s.local_date).length + 1, logged_at: new Date(now()).toISOString() }
      e.sets.push(row)
      save()
    },
    async updateSet(id, value) {
      const s = db.engine.sets.find((x) => x.id === id) ?? fail('Set not found')
      if (!dayIsOpen(db.engine, s.local_date, now())) fail('That day is closed')
      s.value = s.exercise === 'walk' ? Math.round(value * 1000) / 1000 : Math.round(value)
      save()
    },
    async deleteSet(id) {
      const s = db.engine.sets.find((x) => x.id === id)
      if (!s) return
      if (!dayIsOpen(db.engine, s.local_date, now())) fail('That day is closed')
      db.engine.sets = db.engine.sets.filter((x) => x.id !== id)
      save()
    },
    async planPause(date) { try { planPause(db.engine, date, now()) } catch (e) { fail((e as Error).message) } save(); return status() },
    async cancelPause(date) { try { cancelPause(db.engine, date, now()) } catch (e) { fail((e as Error).message) } save(); return status() },

    async saveSchedule(times) {
      for (const [k, v] of Object.entries(times)) { if (v) db.schedule[k] = v; else delete db.schedule[k] }
      save(); return status()
    },
    async savePrefs(p) { db.prefs = { ...db.prefs, ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) } as Prefs; save(); return status() },
    async savePush() { db.pushOn = true; save() },
    async removePush() { db.pushOn = false; save() },

    async getSets(from, to) { return db.engine.sets.filter((s) => s.local_date >= from && s.local_date <= to) },
    async getProgress(weeks): Promise<Progress> {
      const e = db.engine
      const t = today(e, now())
      const out: Progress['weeks'] = []
      for (let i = weeks - 1; i >= 0; i--) {
        const ws = addDays(mondayOf(t), -7 * i)
        const totals = totalsFor(e.sets.filter((s) => s.local_date >= ws && s.local_date < addDays(ws, 7)))
        out.push({ week_start: ws, totals })
      }
      const bests: Progress['bests'] = {}
      for (const id of EXERCISE_IDS) {
        const per = new Map<string, number>()
        for (const s of e.sets) if (s.exercise === id) per.set(s.local_date, (per.get(s.local_date) ?? 0) + s.value)
        const m = Math.max(0, ...per.values())
        if (m > 0) bests[id] = m
      }
      return { weeks: out, bests, longest_streak: Math.max(streakNow(e, now()), ...e.days.map((d) => d.streak_after), 0), logged_days: e.days.filter((d) => d.status === 'logged').length }
    },
    async friends(weekStart) { return board(weekStart) },
    async createInvite() { return { code: 'DEMO42', expires_at: new Date(now() + 7 * DAY).toISOString() } },
    async redeemInvite() { return { ok: false, error: 'Friend codes need the online version of the app.' } },
    async removeFriend() {},
    async blockFriend() {},
    async nudge(id) {
      const t = today(db.engine, now())
      if (db.nudged.includes(id + t)) return { ok: false, error: 'You already nudged them today.' }
      db.nudged.push(id + t); save()
      return { ok: true }
    },

    async getBody() { return structuredClone(body()) },
    async saveBody(p) { Object.assign(body().settings, p); save(); return structuredClone(body()) },
    async saveWeight(date, kg) {
      if (date > today(db.engine, now())) fail('Pick a day that is not in the future')
      if (!(kg >= 20 && kg <= 400)) fail('Check that number')
      body().weights = [...body().weights.filter((w) => w.date !== date), { date, kg: Math.round(kg * 100) / 100 }].sort((a, b) => a.date.localeCompare(b.date))
      save(); return structuredClone(body())
    },
    async deleteWeight(date) { body().weights = body().weights.filter((w) => w.date !== date); save(); return structuredClone(body()) },

    async exportData() { const s = status(); return { profile: s.profile, sets: db.engine.sets, days: db.engine.days, gems: db.engine.ledger, body: body() } },
    async deleteAccount() { db = fresh(); save(); emit() },
  }
}

export type { DayResult }

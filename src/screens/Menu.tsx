import { useEffect, useRef, useState } from 'react'
import { api } from '../lib'
import { APP_NAME, DEMO } from '../config'
import { StoneIcon } from '../components/StoneIcon'
import { Chevron, Sheet, Switch } from '../components/ui'
import { InstallSteps } from './Onboarding'
import { BodyPage, CalorieSettingsPage, EntriesPage, HeightPage, StridePage, UnitsPage, WeighPage } from './Body'
import { WALK_UNITS, weightText } from '../lib/units'
import { addDays, deviceTimeZone, formatDay } from '../lib/dates'
import { currentSubscription, disablePush, enablePush, pushBlocker } from '../lib/push'
import { playSound, setSoundsOn, soundsOn } from '../lib/sounds'
import { setTheme, THEME_IDS, THEMES, useTheme } from '../lib/theme'
import type { MessageType, Status, Tone } from '../types'
import { useApp } from '../store'

export type Page = 'menu' | 'theme' | 'units' | 'body' | 'rest' | 'reminders' | 'profile' | 'account' | 'stride' | 'weigh' | 'height' | 'entries' | 'calories'
const TITLES: Record<Page, string> = {
  menu: 'Menu', theme: 'Theme', units: 'Units', body: 'Height and weight', rest: 'Rest days', reminders: 'Reminders', profile: 'Profile',
  account: 'Data and account', stride: 'Steps in 1 km', weigh: 'Add weight', height: 'Height', entries: 'Past weights', calories: 'Calories',
}
const BACK: Partial<Record<Page, Page>> = { stride: 'units', weigh: 'body', height: 'body', entries: 'body', calories: 'body' }

/** Everything used less than daily lives here. */
export function Menu({ onClose }: { onClose: () => void }) {
  const { status, gems, body } = useApp()
  const { picked } = useTheme()
  const [page, setPage] = useState<Page>('menu')
  const pushOn = usePushOn(status)
  if (!status?.profile) return null
  const time = status.schedule[0]?.time.slice(0, 5) ?? '18:00'
  const latest = body.weights.at(-1)

  const items: [Page, string][] = [
    ['theme', THEMES[picked].name],
    ['units', WALK_UNITS[body.settings.walk_unit].name],
    ['body', latest ? weightText(latest.kg, body.settings.weight_unit) : ''],
    ['rest', `${gems} gem${gems === 1 ? '' : 's'}`],
    ['reminders', pushOn ? time : 'Off'],
    ['profile', ''],
    ['account', ''],
  ]

  return (
    <Sheet title={TITLES[page]} onClose={onClose} onBack={page === 'menu' ? undefined : () => setPage(BACK[page] ?? 'menu')} clear={page === 'theme'}>
      {page === 'menu' && items.map(([id, value]) => (
        <button className="menurow" key={id} onClick={() => setPage(id)}>
          <span className="grow">{TITLES[id]}</span>
          <span className="value2">{value}</span>
          <Chevron />
        </button>
      ))}
      {page === 'theme' && <ThemePage />}
      {page === 'units' && <UnitsPage go={setPage} />}
      {page === 'stride' && <StridePage go={setPage} />}
      {page === 'body' && <BodyPage go={setPage} />}
      {page === 'weigh' && <WeighPage go={setPage} />}
      {page === 'height' && <HeightPage go={setPage} />}
      {page === 'entries' && <EntriesPage />}
      {page === 'calories' && <CalorieSettingsPage />}
      {page === 'rest' && <RestPage />}
      {page === 'reminders' && <RemindersPage />}
      {page === 'profile' && <ProfilePage />}
      {page === 'account' && <AccountPage />}
    </Sheet>
  )
}

/** Is this phone registered? The server only knows how many devices there are, so the browser has to say. */
function usePushOn(s: Status | null): boolean {
  const [here, setHere] = useState(false)
  useEffect(() => {
    let live = true
    currentSubscription().then((sub) => { if (live) setHere(!!sub) }).catch(() => {})
    return () => { live = false }
  }, [s])
  return here && !!s && s.push_devices > 0 && Notification.permission === 'granted'
}

/** Run a change, say what went wrong if it did. */
function useRun() {
  const { showToast, setStatus } = useApp()
  const run = async (fn: () => Promise<unknown>) => {
    try { await fn() } catch (e) { showToast((e as Error).message) }
  }
  return { run, save: (fn: () => Promise<Status>) => run(async () => setStatus(await fn())) }
}

function ThemePage() {
  const { picked, autoNight } = useTheme()
  return (
    <>
      <div className="swatches" role="group" aria-label="Theme">
        {THEME_IDS.map((id) => (
          <button key={id} aria-pressed={picked === id} onClick={() => setTheme({ id })}>
            <span style={{ background: THEMES[id].bg }}>
              <svg width="38" height="44" viewBox="0 0 38 44" aria-hidden="true">
                <rect x="2" y="33" width="34" height="11" rx="5.5" fill="#5b82ab" /><rect x="5" y="22" width="29" height="10" rx="5" fill="#d8a240" />
                <rect x="9" y="11" width="21" height="10" rx="5" fill="#c75a41" /><rect x="12" y="1" width="15" height="9" rx="4" fill="#80599a" />
              </svg>
            </span>
            {THEMES[id].name}
          </button>
        ))}
      </div>
      <div className="setting">
        <span className="grow">Use Night when my phone is dark</span>
        <Switch on={autoNight} label="Use Night when my phone is dark" set={(v) => setTheme({ autoNight: v })} />
      </div>
    </>
  )
}

function RestPage() {
  const { status, today, gems } = useApp()
  const { save } = useRun()
  if (!status?.profile) return null
  const cap = status.gems.cap
  const paused = new Set(status.pauses)
  return (
    <>
      <div className="gems" role="img" aria-label={`${gems} of ${cap} gems`}>
        {Array.from({ length: cap }, (_, i) => <span key={i} className={i < gems ? '' : 'spent'}><StoneIcon kind="gem" width={46} height={27} /></span>)}
        <b>{gems} of {cap}</b>
      </div>
      <p className="muted">A gem holds your streak for a day. You get one every Monday.</p>
      <div className="week" role="group" aria-label="Pick a rest day">
        {Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((d) => {
          const on = paused.has(d)
          return (
            <button key={d} aria-pressed={on} disabled={!on && gems < 1} aria-label={`Rest on ${formatDay(d, { weekday: 'long', day: 'numeric', month: 'long' })}`}
              onClick={() => void save(() => (on ? api.cancelPause(d) : api.planPause(d)))}>
              <span>{formatDay(d, { weekday: 'short' })}</span><b>{+d.slice(8)}</b>
            </button>
          )
        })}
      </div>
      <div className="setting">
        <span className="grow">Use a gem if I miss a day</span>
        <Switch on={status.profile.auto_protect} label="Use a gem if I miss a day" set={(v) => void save(() => api.saveProfile({ autoProtect: v }))} />
      </div>
    </>
  )
}

const WEEK = [1, 2, 3, 4, 5, 6, 7]
const DAYN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const TONES: { id: Tone; label: string }[] = [{ id: 'friendly', label: 'Friendly' }, { id: 'cheeky', label: 'Cheeky' }, { id: 'coach', label: 'Coach' }]
const TYPES: { id: MessageType; label: string }[] = [
  { id: 'workout', label: 'Workout reminder' },
  { id: 'risk', label: 'Streak warning' },
  { id: 'gem', label: 'Gem used' },
  { id: 'nudge', label: 'Friend nudges' },
  { id: 'weekly', label: 'Weekly result' },
]

/** A time field saved shortly after the last change, and at once if the sheet closes first. */
function TimeInput({ value, onSave, label }: { value: string; onSave: (v: string) => void; label: string }) {
  const [text, setText] = useState(value.slice(0, 5))
  const pending = useRef<{ timer: number; v: string } | null>(null)
  const save = useRef(onSave)
  save.current = onSave
  const flush = () => {
    const p = pending.current
    if (!p) return
    window.clearTimeout(p.timer)
    pending.current = null
    save.current(p.v)
  }
  useEffect(() => { if (!pending.current) setText(value.slice(0, 5)) }, [value])
  useEffect(() => flush, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <input className="field" type="time" aria-label={label} value={text} onBlur={flush}
      onChange={(e) => {
        setText(e.target.value)
        if (pending.current) window.clearTimeout(pending.current.timer)
        pending.current = { v: e.target.value, timer: window.setTimeout(flush, 900) }
      }} />
  )
}

function RemindersPage() {
  const { status, refresh, showToast } = useApp()
  const { save } = useRun()
  const [busy, setBusy] = useState(false)
  const [more, setMore] = useState(false)
  const [perDay, setPerDay] = useState(false)
  const [sounds, setSounds] = useState(soundsOn)
  const pushOn = usePushOn(status)
  if (!status) return null
  const prefs = status.prefs
  const blocker = pushBlocker()
  const times: Record<number, string> = Object.fromEntries(status.schedule.map((s) => [s.weekday, s.time.slice(0, 5)]))
  const main = times[1] ?? Object.values(times)[0] ?? ''
  const varies = WEEK.some((d) => (times[d] ?? '') !== main)
  const everyDay = (v: string) => void save(() => api.saveSchedule(Object.fromEntries(WEEK.map((d) => [String(d), v]))))

  async function toggle(v: boolean) {
    setBusy(true)
    try {
      if (v) { const r = await enablePush(api); if (r !== 'ok') showToast(r === 'denied' ? 'Notifications were not allowed' : 'Not available on this device') }
      else await disablePush(api)
      await refresh()
    } catch (e) { showToast((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <>
      {blocker === 'install' && <><p className="note"><b>Add to your home screen first</b>iPhone only sends reminders to the installed app.</p><InstallSteps /></>}
      {blocker === 'ios-old' && <p className="note"><b>Needs iOS 16.4 or later</b>Update your iPhone to get reminders.</p>}
      {blocker === 'unsupported' && <p className="note"><b>Not available here</b>This browser cannot receive reminders.</p>}
      {blocker === 'no-key' && <p className="note"><b>{DEMO ? 'Demo mode' : 'Not set up'}</b>{DEMO ? 'Reminders come with the online version.' : 'This build has no push key. See SETUP.md.'}</p>}
      {blocker === 'denied' && <p className="note"><b>Blocked</b>Allow notifications for {APP_NAME} in your phone settings, then come back.</p>}
      {!blocker && (
        <div className="setting">
          <span className="grow">Reminders on this phone</span>
          <Switch on={pushOn} disabled={busy} label="Reminders on this phone" set={(v) => void toggle(v)} />
        </div>
      )}
      <div className="setting">
        <span className="grow">
          Workout time
          <small>{varies ? 'Differs by day. A change here sets every day.' : main ? '' : 'Not set, so 18:00'}</small>
        </span>
        <TimeInput value={main} label="Workout time" onSave={everyDay} />
      </div>
      <div className="tones" role="group" aria-label="Tone">
        {TONES.map((t) => <button key={t.id} aria-pressed={prefs.tone === t.id} onClick={() => void save(() => api.savePrefs({ tone: t.id }))}>{t.label}</button>)}
      </div>
      {more && (
        <>
          {TYPES.map((t) => (
            <div className="setting plain" key={t.id}>
              <span className="grow">{t.label}</span>
              <Switch on={prefs.types_on.includes(t.id)} label={t.label}
                set={(v) => void save(() => api.savePrefs({ types_on: v ? [...prefs.types_on, t.id] : prefs.types_on.filter((x) => x !== t.id) }))} />
            </div>
          ))}
          <div className="setting plain">
            <span className="grow">Sounds while the app is open</span>
            <Switch on={sounds} label="Sounds while the app is open" set={(v) => {
              setSounds(v); setSoundsOn(v)
              if (v) { playSound('reminder'); window.setTimeout(() => playSound('nudge'), 1500) } // hear both
            }} />
          </div>
          <div className="setting plain quiet">
            <span className="grow">Quiet hours</span>
            <TimeInput value={prefs.quiet_start} label="Quiet hours start" onSave={(v) => { if (v) void save(() => api.savePrefs({ quiet_start: v })) }} />
            <span className="muted">to</span>
            <TimeInput value={prefs.quiet_end} label="Quiet hours end" onSave={(v) => { if (v) void save(() => api.savePrefs({ quiet_end: v })) }} />
          </div>
          <button className="setting plain rowbtn" aria-expanded={perDay} onClick={() => setPerDay(!perDay)}>
            <span className="grow">Different time each day</span>
            <span className="muted">{varies ? 'On' : 'Off'}</span>
          </button>
          {perDay && (
            <div className="days">
              {DAYN.map((d, i) => (
                <label key={d}>{d}
                  <TimeInput value={times[i + 1] ?? ''} label={`${d} workout time`} onSave={(v) => void save(() => api.saveSchedule({ [String(i + 1)]: v }))} />
                </label>
              ))}
            </div>
          )}
          {status.schedule.length > 0 && (
            <button className="setting plain rowbtn" onClick={() => everyDay('')}>Clear workout times</button>
          )}
        </>
      )}
      <button className="setting rowbtn muted" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Fewer options' : 'More options'}</button>
    </>
  )
}

function ProfilePage() {
  const { status } = useApp()
  const { save } = useRun()
  const [name, setName] = useState(status?.profile?.display_name ?? '')
  if (!status?.profile) return null
  const p = status.profile
  const tzNow = deviceTimeZone()
  const saveName = () => {
    const n = name.trim()
    if (!n) return setName(p.display_name)
    if (n !== p.display_name) void save(() => api.saveProfile({ name: n }))
  }
  return (
    <>
      <label className="named">Name
        <input className="field" type="text" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} onBlur={saveName}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
      </label>
      {name.trim() && name.trim() !== p.display_name && <button className="wide main" onClick={saveName}>Save name</button>}
      <div className="setting">
        <span className="grow">Friends can see my totals<small>Off shows friends only your points</small></span>
        <Switch on={p.share_totals} label="Friends can see my totals" set={(v) => void save(() => api.saveProfile({ shareTotals: v }))} />
      </div>
      <div className="setting">
        <span className="grow">Time zone
          <small>{p.timezone.replace('_', ' ')}{p.pending_tz ? `, changing to ${p.pending_tz.replace('_', ' ')} tomorrow` : ''}</small>
        </span>
        {tzNow !== p.timezone && tzNow !== p.pending_tz && (
          <button className="pill" onClick={() => void save(() => api.saveProfile({ tz: tzNow }))}>Use {tzNow.split('/').pop()?.replace('_', ' ')}</button>
        )}
      </div>
    </>
  )
}

function AccountPage() {
  const { session, refresh } = useApp()
  const { run } = useRun()
  const [confirming, setConfirming] = useState(false)

  const download = () => run(async () => {
    const data = await api.exportData()
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url; a.download = 'steppingstones-data.json'; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  })

  return (
    <>
      <button className="menurow" onClick={() => void download()}>Download my data</button>
      <button className="menurow" onClick={() => void run(() => api.signOut())}>Sign out</button>
      {!confirming ? (
        <button className="menurow warn" onClick={() => setConfirming(true)}>Delete my account</button>
      ) : (
        <div className="note">
          <b>This cannot be undone</b>
          Your sets, streaks, gems and friendships are deleted for good.
          <div className="pair">
            <button className="pill warn" onClick={() => void run(async () => { await api.deleteAccount(); await api.signOut() })}>Delete everything</button>
            <button className="pill" onClick={() => setConfirming(false)}>Keep my account</button>
          </div>
        </div>
      )}
      {api.demo && (
        <>
          <p className="muted">Demo tools</p>
          <div className="pair">
            <button className="pill" onClick={() => void run(async () => { await api.demo!.nextDay(); await refresh() })}>Skip to tomorrow</button>
            <button className="pill" onClick={() => void run(async () => { await api.demo!.reset(); location.reload() })}>Reset demo</button>
          </div>
        </>
      )}
      <p className="muted small">{session?.email ? `Signed in as ${session.email}. ` : ''}{APP_NAME}{DEMO ? ' (demo mode)' : ''}</p>
    </>
  )
}

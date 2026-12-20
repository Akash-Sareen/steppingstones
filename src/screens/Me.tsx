import { useEffect, useState } from 'react'
import { api } from '../lib'
import { APP_NAME, DEMO } from '../config'
import { Avatar, StoneIcon } from '../components/StoneIcon'
import { InstallSteps } from './Onboarding'
import { addDays, deviceTimeZone, formatDay } from '../lib/dates'
import { disablePush, enablePush, isStandalone, pushBlocker } from '../lib/push'
import type { MessageType, Tone } from '../types'
import { useApp } from '../store'

const DAYN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const TYPES: { id: MessageType; label: string; help: string }[] = [
  { id: 'workout', label: 'Workout reminder', help: 'At your workout time, or 18:00' },
  { id: 'risk', label: 'Streak warning', help: 'Evening, only if nothing is logged' },
  { id: 'gem', label: 'Gem used', help: 'When a gem held your streak' },
  { id: 'nudge', label: 'Friend nudges', help: 'When a friend pokes you' },
  { id: 'weekly', label: 'Weekly result', help: 'Mondays, added to the reminder' },
]
const TONES: { id: Tone; label: string }[] = [{ id: 'friendly', label: 'Friendly' }, { id: 'cheeky', label: 'Cheeky' }, { id: 'coach', label: 'Coach' }]

function Switch({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) {
  return <button className="sw" role="switch" aria-checked={on} aria-label={label} onClick={() => set(!on)} />
}

export function Me() {
  const { status, setStatus, refresh, today, gems, showToast, session } = useApp()
  const [name, setName] = useState(status?.profile?.display_name ?? '')
  const [times, setTimes] = useState<Record<number, string>>({})
  const [busy, setBusy] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const [pushOn, setPushOn] = useState(false)

  useEffect(() => {
    if (!status) return
    setName(status.profile?.display_name ?? '')
    setTimes(Object.fromEntries(status.schedule.map((s) => [s.weekday, s.time])))
    setPushOn(status.push_devices > 0 && 'Notification' in window && Notification.permission === 'granted')
  }, [status])
  if (!status || !status.profile) return null
  const p = status.profile
  const prefs = status.prefs
  const blocker = pushBlocker()
  const tzNow = deviceTimeZone()

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) showToast(ok) } catch (e) { showToast((e as Error).message) }
  }
  const saveProfile = (patch: Parameters<typeof api.saveProfile>[0]) => run(async () => setStatus(await api.saveProfile(patch)))
  const savePrefs = (patch: Parameters<typeof api.savePrefs>[0]) => run(async () => setStatus(await api.savePrefs(patch)))
  const saveTimes = (t: Record<string, string>) => run(async () => setStatus(await api.saveSchedule(t)))

  const paused = new Set(status.pauses)
  const next7 = Array.from({ length: 8 }, (_, i) => addDays(today, i))
  const first = times[1] ?? Object.values(times)[0] ?? ''

  return (
    <>
      <h2>Me</h2>

      <div className="row">
        <Avatar name={p.display_name} url={p.avatar_url} big />
        <div>
          <b style={{ fontSize: 20 }}>{p.display_name}</b>
          <div className="muted small">{session?.email ?? ''}</div>
        </div>
      </div>

      <h3>Gems</h3>
      <div className="row" style={{ gap: 6 }} aria-label={`${gems} of ${status.gems.cap} gems`}>
        {Array.from({ length: status.gems.cap }, (_, i) => (
          <span key={i} style={{ opacity: i < gems ? 1 : 0.25 }}><StoneIcon kind="gem" width={44} height={26} /></span>
        ))}
        <span className="muted small" style={{ marginLeft: 6 }}>{gems} of {status.gems.cap}. You get 1 every Monday.</span>
      </div>
      <p className="muted small" style={{ margin: '10px 0 4px' }}>Rest day: pick a day to hold your streak. It costs a gem, and you get it back if you log anyway.</p>
      <div className="chips s">
        {next7.map((d) => {
          const on = paused.has(d)
          return (
            <button key={d} aria-pressed={on} disabled={!on && gems < 1} onClick={() => run(async () => setStatus(on ? await api.cancelPause(d) : await api.planPause(d)))}>
              {d === today ? 'Today' : formatDay(d, { weekday: 'short', day: 'numeric' })}
            </button>
          )
        })}
      </div>
      <div className="row sp" style={{ minHeight: 56 }}>
        <div>Use a gem automatically<div className="muted small">If you miss a day, a gem covers it</div></div>
        <Switch on={p.auto_protect} label="Use a gem automatically" set={(v) => saveProfile({ autoProtect: v })} />
      </div>

      <h3>Workout time</h3>
      <p className="muted small">Optional. Reminders arrive at this time.</p>
      <div className="row" style={{ margin: '8px 0', flexWrap: 'wrap' }}>
        <input type="time" value={first} onChange={(e) => setTimes(Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => [d, e.target.value])))} aria-label="Workout time" />
        <button className="pill" onClick={() => saveTimes(Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => [String(d), first])))}>Apply to all days</button>
        <button className="pill" onClick={() => saveTimes(Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => [String(d), ''])))}>Clear</button>
      </div>
      <details>
        <summary style={{ minHeight: 44, display: 'flex', alignItems: 'center' }}>Set each day separately</summary>
        <div className="days">
          {DAYN.map((d, i) => (
            <label key={d}>{d}
              <input type="time" value={times[i + 1] ?? ''} onChange={(e) => setTimes({ ...times, [i + 1]: e.target.value })} onBlur={() => saveTimes({ [String(i + 1)]: times[i + 1] ?? '' })} aria-label={`${d} workout time`} />
            </label>
          ))}
        </div>
      </details>

      <h3>Reminders</h3>
      {blocker === 'install' && <><p className="note"><b>Add to your home screen first</b>iPhone only sends reminders to the installed app.</p><InstallSteps /></>}
      {blocker === 'ios-old' && <p className="note"><b>Needs iOS 16.4 or later</b>Update your iPhone to get reminders.</p>}
      {blocker === 'unsupported' && <p className="note"><b>Not available here</b>This browser cannot receive reminders.</p>}
      {blocker === 'no-key' && <p className="note"><b>{DEMO ? 'Demo mode' : 'Not set up'}</b>{DEMO ? 'Reminders come with the online version.' : 'This build has no push key. See SETUP.md.'}</p>}
      {blocker === 'denied' && <p className="note"><b>Blocked</b>Allow notifications for {APP_NAME} in your phone settings, then come back.</p>}
      {!blocker && (
        <div className="row sp" style={{ minHeight: 56 }}>
          <div>Reminders on this phone<div className="muted small">{isStandalone() ? 'Installed app' : 'Browser'}</div></div>
          <Switch on={pushOn} label="Reminders on this phone" set={async (v) => {
            setBusy(true)
            try {
              if (v) { const r = await enablePush(api); if (r !== 'ok') showToast(r === 'denied' ? 'Notifications were not allowed' : 'Not available on this device') }
              else await disablePush(api)
              await refresh()
            } catch (e) { showToast((e as Error).message) } finally { setBusy(false) }
          }} />
        </div>
      )}
      <div className="chips s" role="group" aria-label="Tone" style={{ opacity: busy ? 0.5 : 1 }}>
        {TONES.map((t) => <button key={t.id} aria-pressed={prefs.tone === t.id} onClick={() => savePrefs({ tone: t.id })}>{t.label}</button>)}
      </div>
      {TYPES.map((t) => (
        <div className="row sp" key={t.id} style={{ minHeight: 56 }}>
          <div>{t.label}<div className="muted small">{t.help}</div></div>
          <Switch on={prefs.types_on.includes(t.id)} label={t.label} set={(v) => savePrefs({ types_on: v ? [...prefs.types_on, t.id] : prefs.types_on.filter((x) => x !== t.id) })} />
        </div>
      ))}
      <div style={{ minHeight: 56, padding: '6px 0' }}>
        <div>Quiet hours<div className="muted small">No messages in this window</div></div>
        <div className="row" style={{ marginTop: 6 }}>
          <input type="time" value={prefs.quiet_start} onChange={(e) => savePrefs({ quiet_start: e.target.value })} aria-label="Quiet hours start" />
          <span className="muted">to</span>
          <input type="time" value={prefs.quiet_end} onChange={(e) => savePrefs({ quiet_end: e.target.value })} aria-label="Quiet hours end" />
        </div>
      </div>

      <h3>Profile</h3>
      <div className="row">
        <input className="full" type="text" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} aria-label="Display name" />
        <button className="pill" disabled={!name.trim() || name === p.display_name} onClick={() => saveProfile({ name: name.trim() })}>Save</button>
      </div>
      <div className="row sp" style={{ minHeight: 56 }}>
        <div>Share my exercise totals<div className="muted small">Off shows friends only your points</div></div>
        <Switch on={p.share_totals} label="Share my exercise totals" set={(v) => saveProfile({ shareTotals: v })} />
      </div>
      <div className="row sp" style={{ minHeight: 56 }}>
        <div>Time zone<div className="muted small">{p.timezone.replace('_', ' ')}{p.pending_tz ? `, changing to ${p.pending_tz.replace('_', ' ')} tomorrow` : ''}</div></div>
        {tzNow !== p.timezone && tzNow !== p.pending_tz && (
          <button className="pill" onClick={() => saveProfile({ tz: tzNow })}>Use {tzNow.split('/').pop()?.replace('_', ' ')}</button>
        )}
      </div>

      <h3>Your data</h3>
      <div style={{ display: 'grid', gap: 8 }}>
        <button className="wide" onClick={() => run(async () => {
          const data = await api.exportData()
          const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
          const a = document.createElement('a')
          a.href = url; a.download = 'steppingstones-data.json'; a.click()
          setTimeout(() => URL.revokeObjectURL(url), 2000)
        })}>Download my data</button>
        <button className="wide" onClick={() => run(async () => { await api.signOut() })}>Sign out</button>
        {!confirmDel ? (
          <button className="wide warn" onClick={() => setConfirmDel(true)}>Delete my account</button>
        ) : (
          <div className="note">
            <b>This cannot be undone</b>
            Your sets, streaks, gems and friendships are deleted for good.
            <div className="row" style={{ marginTop: 8 }}>
              <button className="pill warn" onClick={() => run(async () => { await api.deleteAccount(); await api.signOut() })}>Delete everything</button>
              <button className="pill" onClick={() => setConfirmDel(false)}>Keep my account</button>
            </div>
          </div>
        )}
      </div>

      {api.demo && (
        <>
          <h3>Demo tools</h3>
          <div className="row">
            <button className="pill" onClick={() => run(async () => { await api.demo!.nextDay(); await refresh() })}>Skip to tomorrow</button>
            <button className="pill" onClick={() => run(async () => { await api.demo!.reset(); location.reload() })}>Reset demo</button>
          </div>
        </>
      )}
      <p className="muted small" style={{ marginTop: 18 }}>{APP_NAME} {DEMO ? '(demo mode)' : ''}</p>
    </>
  )
}

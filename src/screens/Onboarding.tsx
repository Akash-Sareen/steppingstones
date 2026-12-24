import { useEffect, useState } from 'react'
import { api } from '../lib'
import { APP_NAME, DEMO } from '../config'
import { Logo } from '../components/Logo'
import { Avatar } from '../components/StoneIcon'
import { deviceTimeZone } from '../lib/dates'
import { canPromptInstall, enablePush, onInstallChange, platform, promptInstall, pushBlocker } from '../lib/push'
import { useApp } from '../store'

const ShareIcon = () => (
  <svg viewBox="0 0 24 24" aria-label="the Share button"><path d="M12 15V3M8 7l4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" /></svg>
)
const PlusIcon = () => (
  <svg viewBox="0 0 24 24" aria-label="plus"><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M12 8v8M8 12h8" /></svg>
)

export function InstallSteps() {
  const p = platform()
  const [, tick] = useState(0)
  useEffect(() => onInstallChange(() => tick((n) => n + 1)), [])
  if (p === 'ios') {
    return (
      <ol className="steps">
        <li>Open this page in <b>Safari</b>.</li>
        <li>Tap <b>Share</b> <ShareIcon /> at the bottom of the screen.</li>
        <li>Scroll down and tap <b>Add to Home Screen</b> <PlusIcon />, then <b>Add</b>.</li>
        <li>Open <b>{APP_NAME}</b> from your home screen. Reminders only work from there.</li>
      </ol>
    )
  }
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {canPromptInstall() && <button className="wide main" onClick={() => void promptInstall()}>Install {APP_NAME}</button>}
      <ol className="steps">
        <li>Open this page in <b>Chrome</b>.</li>
        <li>Tap the <b>menu</b> (three dots), then <b>Install app</b>.</li>
        <li>Open <b>{APP_NAME}</b> from your home screen.</li>
      </ol>
    </div>
  )
}

export function InstallStep({ onSkip }: { onSkip: () => void }) {
  return (
    <div className="full-step">
      <Logo />
      <h1>Add {APP_NAME} to your home screen</h1>
      <p className="lead">It opens like an app, works with no signal and can send you reminders.</p>
      <InstallSteps />
      <div className="grow" />
      <button className="wide" onClick={onSkip}>Continue in the browser instead</button>
      <p className="muted small">On iPhone, sign in after you install. The home screen app keeps its own sign-in.</p>
    </div>
  )
}

export function Login() {
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <div className="full-step">
      <Logo />
      <h1>{APP_NAME}</h1>
      <p className="lead">Log a little each day. Every day adds a stone to your cairn, and friends add theirs.</p>
      <div className="grow" />
      {err && <p className="err" role="alert">{err}</p>}
      <button
        className="wide main"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try { await api.signInWithGoogle() } catch (e) { setErr((e as Error).message); setBusy(false) }
        }}
      >
        {DEMO ? 'Try the demo' : 'Continue with Google'}
      </button>
      <p className="muted small">
        {DEMO
          ? 'Demo mode: sample data, kept on this phone only. Nothing is sent anywhere.'
          : 'We only ask for your name and photo. No password is stored.'}
      </p>
    </div>
  )
}

const DAYS = [1, 2, 3, 4, 5, 6, 7]

export function ProfileSetup({ onDone }: { onDone: () => void }) {
  const { session, signup } = useApp()
  const [name, setName] = useState((session?.name ?? '').split(' ')[0].slice(0, 30))
  const [usePhoto, setUsePhoto] = useState(!!session?.avatar)
  const [time, setTime] = useState('')
  const [code, setCode] = useState(localStorage.getItem('ss-invite') ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const tz = deviceTimeZone()

  async function go() {
    if (!name.trim()) return setErr('Please pick a name your friends will see.')
    setBusy(true)
    setErr('')
    try {
      await signup(name.trim(), usePhoto ? session?.avatar ?? null : null, tz)
      if (time) await api.saveSchedule(Object.fromEntries(DAYS.map((d) => [String(d), time])))
      if (code.trim()) {
        const r = await api.redeemInvite(code.trim())
        if (r.ok) localStorage.removeItem('ss-invite')
        else setErr(r.error ?? '')
      }
      onDone()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="full-step">
      <div className="dots" aria-hidden="true"><i className="on" /><i className="on" /><i /><i /></div>
      <h1>A few quick things</h1>
      <div className="row">
        <Avatar name={name} url={usePhoto ? session?.avatar : null} big />
        {session?.avatar && (
          <label className="row small">
            <input type="checkbox" checked={usePhoto} onChange={(e) => setUsePhoto(e.target.checked)} /> Use my Google photo
          </label>
        )}
      </div>
      <label>
        <b>Display name</b>
        <input className="full" type="text" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} autoComplete="given-name" />
      </label>
      <label>
        <b>When do you usually work out?</b> <span className="muted">(optional)</span>
        <div className="muted small">Reminders arrive at this time. Without it they come at 18:00. Change it any time from the menu, under Reminders.</div>
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
      </label>
      <label>
        <b>Friend code</b> <span className="muted">(optional)</span>
        <div className="muted small">If a friend invited you, type their 6 character code.</div>
        <input className="full" type="text" value={code} maxLength={8} onChange={(e) => setCode(e.target.value.toUpperCase())} autoCapitalize="characters" />
      </label>
      <p className="muted small">Your time zone is {tz.replace('_', ' ')}. A day runs midnight to midnight there.</p>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="grow" />
      <button className="wide main" onClick={go} disabled={busy}>{busy ? 'Setting up' : 'Next'}</button>
    </div>
  )
}

export function PushStep({ onDone }: { onDone: () => void }) {
  const { refresh } = useApp()
  const [err, setErr] = useState('')
  const blocker = pushBlocker()

  return (
    <div className="full-step">
      <div className="dots" aria-hidden="true"><i className="on" /><i className="on" /><i className="on" /><i className="on" /></div>
      <h1>Want a nudge each day?</h1>
      <p className="lead">One message at your workout time, and an evening warning only when your streak is at risk. You choose the tone later.</p>
      {blocker === 'install' && (
        <>
          <p className="note"><b>One step first</b>On iPhone, reminders only work from the home screen app.</p>
          <InstallSteps />
        </>
      )}
      {blocker === 'ios-old' && <p className="note"><b>Needs a newer iPhone update</b>Reminders need iOS 16.4 or later. You can still use the app and see messages inside it.</p>}
      {blocker === 'unsupported' && <p className="note"><b>Not available here</b>This browser cannot receive reminders. You will see them inside the app.</p>}
      {blocker === 'no-key' && <p className="note"><b>{DEMO ? 'Demo mode' : 'Not set up yet'}</b>{DEMO ? 'Reminders come with the online version.' : 'The push key is missing from this build. See SETUP.md.'}</p>}
      {blocker === 'denied' && <p className="note"><b>Blocked</b>Notifications are blocked for this app. Turn them on in your phone settings.</p>}
      {err && <p className="err" role="alert">{err}</p>}
      <div className="grow" />
      {!blocker && (
        <button
          className="wide main"
          onClick={async () => {
            try {
              const r = await enablePush(api)
              if (r === 'ok') { await refresh(); onDone() }
              else setErr(r === 'denied' ? 'No problem. You can turn reminders on later from the menu, under Reminders.' : 'Reminders are not available on this device.')
            } catch (e) { setErr((e as Error).message) }
          }}
        >
          Turn on reminders
        </button>
      )}
      <button className="wide" onClick={onDone}>{blocker ? 'Continue' : 'Not now'}</button>
    </div>
  )
}

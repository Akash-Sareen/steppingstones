import { useEffect, useRef, useState } from 'react'
import { api } from './lib'
import { useApp, type Tab } from './store'
import { SceneHost } from './components/SceneHost'
import { InstallStep, Login, ProfileSetup, PushStep } from './screens/Onboarding'
import { Today } from './screens/Today'
import { Friends } from './screens/Friends'
import { Progress } from './screens/Progress'
import { Me } from './screens/Me'
import { pilesFromBoard, todayStones } from './lib/stones'
import { isStandalone, platform } from './lib/push'
import type { SceneData, StoneSpec } from './components/cairn3d'
import { StoneIcon } from './components/StoneIcon'

const ICONS: Record<Tab, string> = {
  today: 'M4 20h16M7 20v-5h10v5M9 15v-4h6v4M11 11V8h2v3',
  friends: 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM16 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM2.5 19c.5-3 3-4.5 5.5-4.5s5 1.500 5.500 4.500M14.500 14.800c2.700-.5 5.500.8 6 4.200',
  progress: 'M4 20V10M10 20V4M16 20v-8M22 20H2',
  me: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21c.8-4 4-6 8-6s7.200 2 8 6',
}
const LABEL: Record<Tab, string> = { today: 'Today', friends: 'Friends', progress: 'Progress', me: 'Me' }
const SCENE_H: Record<Tab, string> = { today: '45%', friends: '38%', progress: '30%', me: '30%' }

export function App() {
  const { session, status, loading, online, tab, setTab, toast, dismissToast, board, sets, today, streak, gems, event, fire } = useApp()
  const [skippedInstall, setSkippedInstall] = useState(() => sessionStorage.getItem('ss-skip-install') === '1')
  const [pushDone, setPushDone] = useState(() => localStorage.getItem('ss-push-step') === '1')
  const [setupDone, setSetupDone] = useState(false)
  const [tip, setTip] = useState<StoneSpec | null>(null)
  const [weekStart, setWeekStart] = useState<string | undefined>()
  const prev = useRef(streak)

  // the cairn falls when a streak is lost
  useEffect(() => {
    if (prev.current > 0 && streak === 0 && status) fire('fall')
    prev.current = streak
  }, [streak]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setTip(null) }, [tab])

  if (session === undefined || (session && loading && !status)) return <div className="app" aria-busy="true" />

  if (!session) {
    if (platform() === 'ios' && !isStandalone() && !skippedInstall && api.mode !== 'demo') {
      return <div className="app"><InstallStep onSkip={() => { sessionStorage.setItem('ss-skip-install', '1'); setSkippedInstall(true) }} /></div>
    }
    return <div className="app"><Login /></div>
  }

  if (status && !status.profile && !setupDone) {
    return <div className="app"><ProfileSetup onDone={() => setSetupDone(true)} /></div>
  }
  if (setupDone && !pushDone) {
    return <div className="app"><PushStep onDone={() => { localStorage.setItem('ss-push-step', '1'); setPushDone(true) }} /></div>
  }
  if (!status?.profile) return <div className="app" aria-busy="true" />

  const todaySets = sets.filter((s) => s.local_date === today)
  const data: SceneData =
    tab === 'friends' && board ? { mode: 'friends', piles: pilesFromBoard(board) }
    : tab === 'me' ? { mode: 'me', gems }
    : { mode: 'today', stones: todayStones(status, todaySets) }

  const label =
    data.mode === 'today' ? `Your cairn: ${data.stones.length} stones, a ${streak} day streak`
    : data.mode === 'friends' ? `Friends this week: ${data.piles.map((p) => `${p.name} ${p.sub}`).join(', ')}`
    : `${gems} gems`

  const showHud = tab !== 'friends'
  return (
    <div className="app" style={{ ['--sh' as string]: SCENE_H[tab] }}>
      {!online && <div className="offline" role="status">Offline. Sets are saved on this phone and sent when you reconnect.</div>}
      <div className="scene">
        <SceneHost data={data} event={event} label={label} onTip={setTip} />
        {showHud && (
          <div className="hud">
            {tab === 'me' ? <p className="big" style={{ fontSize: 56 }}>{gems}</p> : <p className="big">{streak}</p>}
            <p>{tab === 'me' ? (gems === 1 ? 'gem' : 'gems') : streak === 1 ? 'day streak' : 'day streak'}</p>
            {tab === 'today' && status.streak.longest > streak && <p className="muted small" style={{ color: 'inherit', opacity: .75 }}>Best {status.streak.longest}</p>}
          </div>
        )}
        {tab !== 'me' && (
          <button className="gemchip" onClick={() => setTab('me')} aria-label={`${gems} gems. Open Me`}>
            <StoneIcon kind="gem" width={30} height={18} /> {gems}
          </button>
        )}
        {tip?.tip && <div className="tip" role="status">{tip.tip}</div>}
      </div>

      <main className="panel">
        {tab === 'today' && <Today />}
        {tab === 'friends' && <Friends weekStart={weekStart} setWeekStart={setWeekStart} />}
        {tab === 'progress' && <Progress />}
        {tab === 'me' && <Me />}
      </main>

      {toast && (
        <div className="toast" role="status">
          <span>{toast.text}</span>
          {toast.undo && <button onClick={() => { toast.undo?.(); dismissToast() }}>Undo</button>}
        </div>
      )}

      <nav className="tabs" aria-label="Main">
        {(Object.keys(ICONS) as Tab[]).map((t) => (
          <button key={t} aria-current={tab === t ? 'page' : undefined} onClick={() => setTab(t)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[t]} /></svg>
            {LABEL[t]}
          </button>
        ))}
      </nav>
    </div>
  )
}

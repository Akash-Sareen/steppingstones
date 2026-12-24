import { useEffect, useRef, useState } from 'react'
import { api } from './lib'
import { useApp, type Tab } from './store'
import { SceneHost } from './components/SceneHost'
import { InstallStep, Login, ProfileSetup, PushStep } from './screens/Onboarding'
import { Today } from './screens/Today'
import { Friends } from './screens/Friends'
import { Progress } from './screens/Progress'
import { Menu } from './screens/Menu'
import { pilesFromBoard, todayStones } from './lib/stones'
import { isStandalone, platform } from './lib/push'
import type { SceneData, StoneSpec } from './components/cairn3d'
import { FrameContext, MenuIcon, PlusIcon } from './components/ui'

const TABS: { id: Tab; name: string }[] = [{ id: 'today', name: 'Today' }, { id: 'friends', name: 'Friends' }, { id: 'progress', name: 'Progress' }]

export function App() {
  const { session, status, loading, online, tab, setTab, toast, dismissToast, board, sets, today, streak, event, fire } = useApp()
  const [skippedInstall, setSkippedInstall] = useState(() => sessionStorage.getItem('ss-skip-install') === '1')
  const [pushDone, setPushDone] = useState(() => localStorage.getItem('ss-push-step') === '1')
  const [setupDone, setSetupDone] = useState(false)
  const [tip, setTip] = useState<StoneSpec | null>(null)
  const [menu, setMenu] = useState(false)
  const [adding, setAdding] = useState(false)
  const [frame, setFrame] = useState<HTMLDivElement | null>(null)
  const [weekStart, setWeekStart] = useState<string | undefined>()
  const prev = useRef(streak)

  // the cairn falls when a streak is lost
  useEffect(() => {
    if (prev.current > 0 && streak === 0 && status) fire('fall')
    prev.current = streak
  }, [streak]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setTip(null); setAdding(false) }, [tab])
  useEffect(() => { if (!session) setMenu(false) }, [session])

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
    : { mode: 'today', stones: todayStones(status, todaySets) }

  const label =
    data.mode === 'today' ? `Your cairn: ${data.stones.length} stones, a ${streak} day streak`
    : `Piles for the week: ${data.piles.map((p) => p.name).join(', ')}`

  const banner = tab === 'today' && (status.streak.yesterday_rescue || (status.streak.paused_today && !todaySets.length))

  return (
    <div className={'app' + (banner ? ' has-banner' : '')} data-tab={tab} ref={setFrame}>
      <FrameContext.Provider value={frame}>
        {!online && <div className="offline" role="status">Offline. Sets are saved on this phone and sent when you reconnect.</div>}
        <div className="scene">
          <SceneHost data={data} event={event} label={label} onTip={setTip} />
          {tab === 'today' && tip?.tip && <div className="tip" role="status">{tip.tip}</div>}
        </div>

        <main>
          {tab === 'today' && <Today />}
          {tab === 'friends' && <Friends weekStart={weekStart} setWeekStart={setWeekStart} adding={adding} closeAdd={() => setAdding(false)} />}
          {tab === 'progress' && <Progress />}
        </main>

        <div className="corner">
          {tab === 'friends' && <button className="icon" aria-label="Add a friend" onClick={() => setAdding(true)}><PlusIcon /></button>}
          <button className="icon" aria-label="Menu" onClick={() => setMenu(true)}><MenuIcon /></button>
        </div>

        <nav className="tabs" aria-label="Main">
          {TABS.map((t) => (
            <button key={t.id} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
              <span>{t.name}</span>
              <i />
            </button>
          ))}
        </nav>

        {menu && <Menu onClose={() => setMenu(false)} />}

        {toast && (
          <div className="toast" role="status">
            <span>{toast.text}</span>
            {toast.undo && <button onClick={() => { toast.undo?.(); dismissToast() }}>Undo</button>}
          </div>
        )}
      </FrameContext.Provider>
    </div>
  )
}

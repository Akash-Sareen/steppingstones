import { useEffect, useState } from 'react'
import { api } from '../lib'
import { Dropdown, Sheet } from '../components/ui'
import { addDays, formatDay, mondayOf } from '../lib/dates'
import { amount, EX, total } from '../lib/exercises'
import { shownNumber, type WalkUnit } from '../lib/units'
import { EXERCISE_IDS, type ExerciseId, type Person } from '../types'
import { useApp } from '../store'
import { APP_NAME } from '../config'

type Metric = 'points' | 'streak' | ExerciseId
const WEEKS_BACK = 8

const exTotal = (p: Person, ex: ExerciseId) => p.days.reduce((a, d) => a + (d.totals?.[ex] ?? 0), 0)
const hidden = (p: Person, m: Metric) => m !== 'points' && m !== 'streak' && !p.me && !p.shares_totals
const score = (p: Person, m: Metric) => (m === 'points' ? Math.round(p.points) : m === 'streak' ? p.streak : exTotal(p, m))
const show = (v: number, m: Metric, w: WalkUnit) => (m === 'points' ? String(v) : m === 'streak' ? `${v} day${v === 1 ? '' : 's'}` : total(m, v, w))
const first = (p: Person) => p.display_name.split(' ')[0]

export function Friends({ weekStart, setWeekStart, adding, closeAdd }: {
  weekStart?: string; setWeekStart: (w?: string) => void; adding: boolean; closeAdd: () => void
}) {
  const { board, loadBoard, showToast, today, status, walk } = useApp()
  const [picked, setMetric] = useState<Metric>('points')
  const [who, setWho] = useState<string | null>(null)

  useEffect(() => { void loadBoard(weekStart) }, [weekStart]) // eslint-disable-line react-hooks/exhaustive-deps

  const thisWeek = mondayOf(today)
  const shown = board?.week_start ?? thisWeek
  const isNow = shown === thisWeek
  // a streak is only known as of today, so past weeks cannot be compared by it
  const metric: Metric = !isNow && picked === 'streak' ? 'points' : picked

  const people = [...(board?.people ?? [])].sort((a, b) => {
    if (hidden(a, metric) !== hidden(b, metric)) return hidden(a, metric) ? 1 : -1
    return metric === 'points' ? 0 : score(b, metric) - score(a, metric) // points arrive already ranked
  })
  const open = people.find((p) => p.user_id === who)

  function headline() {
    if (!board) return ''
    const [one, two] = people.filter((p) => !hidden(p, metric))
    if (!two) return people.length > 1 ? 'Totals are hidden' : 'Just you so far'
    const gap = Math.round((score(one, metric) - score(two, metric)) * 1000) / 1000
    if (gap <= 0 || (metric === 'walk' && shownNumber(gap, walk) <= 0)) return score(one, metric) ? `${one.me ? 'You' : first(one)} and ${two.me ? 'you' : first(two)} are level` : 'Nothing logged yet'
    const by = metric === 'points' ? String(gap) : show(gap, metric, walk)
    return `${one.me ? 'You' : first(one)} ${board.final ? 'won' : one.me ? 'lead' : 'leads'} by ${by}`
  }

  const weeks = Array.from({ length: WEEKS_BACK }, (_, i) => {
    const w = addDays(thisWeek, -7 * i)
    return { value: w, label: i === 0 ? 'This week' : i === 1 ? 'Last week' : `Week of ${formatDay(w, { day: 'numeric', month: 'short' })}` }
  })
  const metrics: { value: Metric; label: string }[] = [
    { value: 'points', label: 'Points' },
    ...(isNow ? [{ value: 'streak' as const, label: 'Streak' }] : []),
    ...EXERCISE_IDS.map((id) => ({ value: id, label: EX[id].name })),
  ]

  return (
    <>
      <div className="friends-head">
        <h1 className="title">{headline()}</h1>
        <div className="drops">
          <Dropdown label="Week" value={shown} options={weeks} onChange={(w) => setWeekStart(w === thisWeek ? undefined : w)} />
          <Dropdown label="Compare by" value={metric} options={metrics} onChange={setMetric} />
        </div>
      </div>

      <div className="people">
        {people.map((p) => (
          <div className="item" key={p.user_id}>
            {p.me ? <span className="name grow">You</span> : <button className="name grow" onClick={() => setWho(p.user_id)}>{p.display_name}</button>}
            {!p.me && isNow && !p.logged_today && (
              <button className="pill" disabled={p.nudged_today} onClick={async () => {
                const r = await api.nudge(p.user_id)
                showToast(r.ok ? `Nudge sent to ${p.display_name}` : r.error ?? 'Could not nudge')
                await loadBoard(weekStart)
              }}>{p.nudged_today ? 'Nudged' : 'Nudge'}</button>
            )}
            <b className="value">{hidden(p, metric) ? 'hidden' : show(score(p, metric), metric, walk)}</b>
          </div>
        ))}
        {board && people.length <= 1 && <p className="muted lead">Invite a friend with the + button and you will each get a cairn to build.</p>}
      </div>

      {adding && <AddSheet onClose={closeAdd} hiding={status?.profile?.share_totals === false} reload={() => loadBoard(weekStart)} />}
      {open && (
        <Sheet title={open.display_name} onClose={() => setWho(null)}>
          <p className="muted">
            {open.streak} day streak, {Math.round(open.points)} points {isNow ? 'this week' : 'that week'}
            {metric !== 'points' && metric !== 'streak' && !hidden(open, metric) ? `, ${amount(metric, exTotal(open, metric), walk)}` : ''}
            {!open.shares_totals ? '. Shares points only.' : ''}
          </p>
          <button className="menurow" onClick={async () => { await api.removeFriend(open.user_id); setWho(null); await loadBoard(weekStart); showToast(`${open.display_name} removed`) }}>Remove friend</button>
          <button className="menurow warn" onClick={async () => { await api.blockFriend(open.user_id); setWho(null); await loadBoard(weekStart); showToast(`${open.display_name} blocked`) }}>Block</button>
        </Sheet>
      )}
    </>
  )
}

function AddSheet({ onClose, hiding, reload }: { onClose: () => void; hiding: boolean; reload: () => Promise<void> }) {
  const { showToast } = useApp()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)

  async function invite() {
    try {
      const { code } = await api.createInvite()
      const link = `${location.origin}/?invite=${code}`
      const text = `Join me on ${APP_NAME}. Install it from the link, sign in, and enter the code ${code} (valid for 7 days).`
      if (navigator.share) {
        try { await navigator.share({ title: APP_NAME, text, url: link }); return } catch { /* cancelled */ }
      }
      await navigator.clipboard?.writeText(`${text} ${link}`)
      showToast(`Invite code ${code} copied. It lasts 7 days.`)
    } catch (e) { showToast((e as Error).message) }
  }

  async function redeem() {
    if (!code.trim()) return
    setBusy(true)
    try {
      const r = await api.redeemInvite(code.trim())
      if (r.ok) { showToast(`You and ${r.friend} are now friends`); await reload(); onClose() }
      else showToast(r.error ?? 'That code did not work')
    } catch (e) { showToast((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <Sheet title="Add a friend" onClose={onClose}>
      <button className="wide main" onClick={() => void invite()}>Share an invite</button>
      <div className="code">
        <input className="field grow" type="text" placeholder="Or enter a code" aria-label="Friend code" value={code} maxLength={8} autoCapitalize="characters"
          onChange={(e) => setCode(e.target.value.toUpperCase())} onKeyDown={(e) => { if (e.key === 'Enter') void redeem() }} />
        <button className="field" disabled={busy || !code.trim()} onClick={() => void redeem()}>Add</button>
      </div>
      <p className="muted">
        Friends see your name, streak, points and daily totals. Nothing else.{hiding ? ' Your exercise totals are hidden.' : ''}
      </p>
    </Sheet>
  )
}

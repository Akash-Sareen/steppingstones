import { useEffect, useState } from 'react'
import { api } from '../lib'
import { Avatar } from '../components/StoneIcon'
import { addDays, formatDay, mondayOf } from '../lib/dates'
import { amount, EX } from '../lib/exercises'
import { EXERCISE_IDS, type ExerciseId, type Person } from '../types'
import { useApp } from '../store'
import { APP_NAME } from '../config'

type Sort = 'points' | 'streak' | ExerciseId

const exTotal = (p: Person, ex: ExerciseId) => p.days.reduce((a, d) => a + (d.totals?.[ex] ?? 0), 0)

export function Friends({ weekStart, setWeekStart }: { weekStart?: string; setWeekStart: (w?: string) => void }) {
  const { board, loadBoard, showToast, today, status } = useApp()
  const [sort, setSort] = useState<Sort>('points')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [manage, setManage] = useState<string | null>(null)

  useEffect(() => { void loadBoard(weekStart) }, [weekStart]) // eslint-disable-line react-hooks/exhaustive-deps

  const people = [...(board?.people ?? [])].sort((a, b) => {
    if (sort === 'streak') return b.streak - a.streak
    if (sort !== 'points') return exTotal(b, sort) - exTotal(a, sort)
    return 0 // already ranked by points, then active days
  })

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
      if (r.ok) { showToast(`You and ${r.friend} are now friends`); setCode(''); await loadBoard(weekStart) }
      else showToast(r.error ?? 'That code did not work')
    } catch (e) { showToast((e as Error).message) } finally { setBusy(false) }
  }

  const thisWeek = mondayOf(today)
  const shown = board?.week_start ?? thisWeek
  const isNow = shown === thisWeek
  const solo = (board?.people.length ?? 0) <= 1

  return (
    <>
      <div className="row sp">
        <div className="row">
          <button className="pill" aria-label="Previous week" onClick={() => setWeekStart(addDays(shown, -7))} style={{ padding: '0 12px' }}>&lsaquo;</button>
          <h2 style={{ margin: 0 }}>{isNow ? 'This week' : `Week of ${formatDay(shown, { day: 'numeric', month: 'short' })}`}</h2>
          <button className="pill" aria-label="Next week" disabled={isNow} onClick={() => setWeekStart(addDays(shown, 7) === thisWeek ? undefined : addDays(shown, 7))} style={{ padding: '0 12px' }}>&rsaquo;</button>
        </div>
        {board && !isNow && <span className="muted small">{board.final ? 'Final' : 'Not final yet'}</span>}
      </div>
      <div className="chips s" role="group" aria-label="Sort the board">
        {(['points', 'streak', ...EXERCISE_IDS] as Sort[]).map((s) => (
          <button key={s} aria-pressed={sort === s} onClick={() => setSort(s)}>{s === 'points' ? 'Points' : s === 'streak' ? 'Streak' : EX[s].name}</button>
        ))}
      </div>
      <div>
        {people.map((p, i) => (
          <div className={'who' + (p.me ? ' me' : '')} key={p.user_id}>
            <span>{i + 1}</span>
            <Avatar name={p.display_name} url={p.avatar_url} />
            <div>
              {p.me ? 'You' : p.display_name}
              <small>{p.streak}-day streak{!p.me && !p.shares_totals ? ', points only' : ''}</small>
            </div>
            <b>{sort === 'points' || sort === 'streak' ? `${Math.round(sort === 'streak' ? p.streak : p.points)} ${sort === 'streak' ? 'days' : 'pts'}` : p.shares_totals || p.me ? amount(sort, exTotal(p, sort)) : 'hidden'}</b>
            {!p.me && isNow && !p.logged_today ? (
              <button className="pill" disabled={p.nudged_today} onClick={async () => {
                const r = await api.nudge(p.user_id)
                showToast(r.ok ? `Nudge sent to ${p.display_name}` : r.error ?? 'Could not nudge')
                await loadBoard(weekStart)
              }}>{p.nudged_today ? 'Nudged' : 'Nudge'}</button>
            ) : !p.me ? (
              <button className="pill" aria-label={`Manage ${p.display_name}`} onClick={() => setManage(manage === p.user_id ? null : p.user_id)}>&hellip;</button>
            ) : <span />}
            {manage === p.user_id && (
              <div className="chips s" style={{ gridColumn: '1 / -1', margin: '0 0 8px' }}>
                <button onClick={async () => { await api.removeFriend(p.user_id); setManage(null); await loadBoard(weekStart); showToast(`${p.display_name} removed`) }}>Remove friend</button>
                <button onClick={async () => { await api.blockFriend(p.user_id); setManage(null); await loadBoard(weekStart); showToast(`${p.display_name} blocked`) }}>Block</button>
              </div>
            )}
          </div>
        ))}
      </div>
      {solo && <p className="muted" style={{ margin: '12px 0' }}>It is quiet in here. Invite a friend and you will each get a cairn to build.</p>}
      <button className="wide main" style={{ marginTop: 12 }} onClick={invite}>Invite a friend</button>
      <h3>Have a code?</h3>
      <div className="row">
        <input className="full" type="text" placeholder="6 character code" value={code} maxLength={8} autoCapitalize="characters"
          onChange={(e) => setCode(e.target.value.toUpperCase())} aria-label="Friend code" />
        <button className="pill" disabled={busy || !code.trim()} onClick={redeem}>Add</button>
      </div>
      <p className="muted small" style={{ marginTop: 10 }}>
        Friends see your name, streak, weekly points and daily totals. They never see your email, workout times, gems or individual sets.
        {status?.profile?.share_totals === false ? ' Your exercise totals are hidden.' : ''}
      </p>
    </>
  )
}

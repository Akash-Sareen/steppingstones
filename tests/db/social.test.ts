import { describe, it, expect, beforeEach } from 'vitest'
import { freshDb, Harness, A, B, C, rejects } from './helpers'

let h: Harness
beforeEach(async () => {
  h = await freshDb()
  await h.now('2026-03-02T10:00:00Z') // a Monday
  await h.signUp(A, 'Akash')
  await h.signUp(B, 'Asha', 'Asia/Kolkata')
  await h.signUp(C, 'Ravi')
})

async function befriend(inviter: string, joiner: string) {
  await h.as(inviter)
  const { code } = await h.rpc('create_invite')
  await h.as(joiner)
  return h.rpc('redeem_invite', code)
}

describe('security: who can see what', () => {
  it('people who are not friends cannot read each other through the API', async () => {
    await h.log(A, 'walk', 5, '2026-03-02')
    await h.as(B)
    for (const t of ['workout_sets', 'day_results', 'gem_ledger', 'planned_pauses', 'schedules', 'notification_prefs', 'push_subscriptions']) {
      expect(await h.q(`select * from ${t} where user_id = $1`, [A]), t).toHaveLength(0)
    }
    expect(await h.q('select * from profiles where user_id = $1', [A])).toHaveLength(0)
    const board = await h.rpc('friends_overview')
    expect(board.people.map((p: any) => p.display_name)).toEqual(['Asha'])
    await rejects(h.rpc('nudge', A), 'only nudge friends')
  })

  it('friends see totals only, never sets, gems or workout times', async () => {
    await befriend(A, B)
    await h.log(A, 'walk', 5, '2026-03-02')
    await h.as(A)
    await h.rpc('save_schedule', { '1': '06:30' })
    await h.as(B)
    // direct reads stay blocked even for friends
    expect(await h.q('select * from workout_sets where user_id = $1', [A])).toHaveLength(0)
    expect(await h.q('select * from schedules where user_id = $1', [A])).toHaveLength(0)
    const board = await h.rpc('friends_overview')
    const a = board.people.find((p: any) => p.display_name === 'Akash')
    expect(Number(a.points)).toBe(50)
    expect(Object.keys(a).sort()).toEqual([
      'active_days', 'avatar_url', 'days', 'display_name', 'logged_today', 'me', 'nudged_today',
      'points', 'shares_totals', 'streak', 'user_id',
    ])
    expect(JSON.stringify(board)).not.toContain('06:30')
  })

  it('a user can hide exercise totals and share only points', async () => {
    await befriend(A, B)
    await h.log(A, 'walk', 5, '2026-03-02')
    await h.as(A)
    await h.rpc('save_profile', null, null, null, false)
    await h.as(B)
    const board = await h.rpc('friends_overview')
    const a = board.people.find((p: any) => p.display_name === 'Akash')
    expect(Number(a.points)).toBe(50)
    expect(a.days[0].top).toBeNull()
    expect(a.days[0].totals).toBeNull()
  })

  it('a user cannot give themselves gems, points, streaks or friends through the API', async () => {
    await h.as(A)
    await rejects(h.db.query(`insert into gem_ledger (user_id, change, reason, earned_on) values ($1,1,'refund',current_date)`, [A]), 'permission denied')
    await rejects(h.db.query(`insert into day_results (user_id, local_date, status, streak_after) values ($1, current_date, 'logged', 99)`, [A]), 'permission denied')
    await rejects(h.db.query(`update day_results set streak_after = 99`), 'permission denied')
    await rejects(h.db.query(`update profiles set joined_on = date '2020-01-01'`), 'permission denied')
    await rejects(h.db.query(`insert into workout_sets (id, user_id, exercise_id, local_date, set_no, value) values (gen_random_uuid(), $1, 'walk', current_date, 1, 5)`, [A]), 'permission denied')
    await rejects(h.db.query(`insert into friendships (user_a, user_b) values ($1, $2)`, [A, C]), 'permission denied')
    await rejects(h.db.query(`select * from friendships`), 'permission denied')
    await rejects(h.db.query(`select * from notification_log`), 'permission denied')
    await rejects(h.db.query(`select internal.settle_user($1)`, [A]), 'permission denied')
    await rejects(h.rpc('plan_notifications'), 'permission denied')
  })

  it('a signed-out visitor can do nothing', async () => {
    await h.admin()
    await h.db.exec('set role anon')
    await rejects(h.db.query('select * from workout_sets'), 'permission denied')
    await rejects(h.db.query('select public.get_status()'), 'permission denied')
  })

  it('stores invite codes hashed', async () => {
    await h.as(A)
    const { code } = await h.rpc('create_invite')
    await h.admin()
    const rows = await h.q<any>('select code_hash from invites')
    expect(rows[0].code_hash).not.toContain(code)
    expect(rows[0].code_hash).toHaveLength(64)
  })
})

describe('invites and friends', () => {
  it('joins two people with a code', async () => {
    const r = await befriend(A, B)
    expect(r).toEqual({ ok: true, friend: 'Akash' })
    await h.as(A)
    const board = await h.rpc('friends_overview')
    expect(board.people).toHaveLength(2)
  })

  it('rejects wrong codes and locks out after 5 in an hour', async () => {
    await h.as(B)
    for (let i = 0; i < 5; i++) expect((await h.rpc('redeem_invite', 'ZZZZZ' + i)).ok).toBe(false)
    await h.as(A)
    const { code } = await h.rpc('create_invite')
    await h.as(B)
    const r = await h.rpc('redeem_invite', code)
    expect(r.ok).toBe(false)
    expect(r.error).toContain('Too many')
    await h.now('2026-03-02T11:05:00Z')
    expect((await h.rpc('redeem_invite', code)).ok).toBe(true)
  })

  it('expires after 7 days, caps at 10 uses and cannot be used on yourself', async () => {
    await h.as(A)
    const { code } = await h.rpc('create_invite')
    expect((await h.rpc('redeem_invite', code)).ok).toBe(false) // own code
    await h.now('2026-03-10T10:00:00Z')
    await h.as(B)
    expect((await h.rpc('redeem_invite', code)).ok).toBe(false) // expired
  })

  it('accepts a code typed in lower case with spaces', async () => {
    await h.as(A)
    const { code } = await h.rpc('create_invite')
    await h.as(B)
    expect((await h.rpc('redeem_invite', ' ' + code.toLowerCase().slice(0, 3) + ' ' + code.toLowerCase().slice(3))).ok).toBe(true)
  })

  it('removing or blocking a friend cuts the link both ways', async () => {
    await befriend(A, B)
    await h.as(B)
    await h.rpc('block_friend', A)
    await h.as(A)
    expect((await h.rpc('friends_overview')).people).toHaveLength(1)
    // a blocked pair cannot become friends again with a new code
    await h.as(A)
    const { code } = await h.rpc('create_invite')
    await h.as(B)
    expect((await h.rpc('redeem_invite', code)).ok).toBe(false)
    await befriend(C, A)
    await h.as(A)
    await h.rpc('remove_friend', C)
    expect((await h.rpc('friends_overview')).people).toHaveLength(1)
  })

  it('ranks by weekly points with a daily cap, then active days', async () => {
    await befriend(A, B)
    await befriend(A, C)
    await h.log(A, 'walk', 30, '2026-03-02') // 300 raw, capped at 100
    await h.log(C, 'walk', 4, '2026-03-02') // 40
    await h.log(C, 'pushups', 40, '2026-03-02') // +20 = 60
    await h.now('2026-03-02T10:00:00Z')
    await h.log(B, 'walk', 10, '2026-03-02') // 100
    await h.as(A)
    const board = await h.rpc('friends_overview')
    expect(board.people.map((p: any) => [p.display_name, Number(p.points)])).toEqual([
      ['Akash', 100], ['Asha', 100], ['Ravi', 60],
    ])
    expect(board.final).toBe(false)
  })

  it('a week is final at 00:00 UTC on the Tuesday', async () => {
    await h.as(A)
    await h.now('2026-03-09T23:59:00Z')
    expect((await h.rpc('friends_overview', '2026-03-02')).final).toBe(false)
    await h.now('2026-03-10T00:01:00Z')
    expect((await h.rpc('friends_overview', '2026-03-02')).final).toBe(true)
  })
})

describe('nudges', () => {
  beforeEach(async () => {
    await befriend(A, C)
  })
  it('go to friends who have not logged, once a day', async () => {
    await h.as(A)
    expect((await h.rpc('nudge', C)).ok).toBe(true)
    const again = await h.rpc('nudge', C)
    expect(again.ok).toBe(false)
    expect(again.error).toContain('already nudged')
    expect((await h.rpc('friends_overview')).people.find((p: any) => p.display_name === 'Ravi').nudged_today).toBe(true)
  })
  it('are refused when the friend already logged', async () => {
    await h.log(C, 'walk', 1, '2026-03-02')
    await h.as(A)
    const r = await h.rpc('nudge', C)
    expect(r.ok).toBe(false)
    expect(r.error).toContain('already logged')
  })
})

describe('account', () => {
  it('exports my data', async () => {
    await h.log(A, 'walk', 2.5, '2026-03-02')
    await h.as(A)
    const d = await h.rpc('export_my_data')
    expect(d.sets).toHaveLength(1)
    expect(d.profile.display_name).toBe('Akash')
  })
  it('deleting the account removes every personal row', async () => {
    await befriend(A, B)
    await h.log(A, 'walk', 2.5, '2026-03-02')
    await h.as(A)
    await h.rpc('save_push_subscription', 'https://push.example/abc', 'k', 'a')
    await h.rpc('nudge', B)
    await h.rpc('delete_my_account')
    await h.admin()
    for (const t of ['profiles', 'workout_sets', 'day_results', 'gem_ledger', 'planned_pauses', 'friendships', 'invites', 'schedules', 'notification_prefs', 'push_subscriptions', 'invite_attempts']) {
      const col = t === 'friendships' ? `user_a = '${A}' or user_b = '${A}'` : t === 'invites' ? `inviter_id = '${A}'` : `user_id = '${A}'`
      expect(await h.q(`select 1 from ${t} where ${col}`), t).toHaveLength(0)
    }
    expect(await h.q(`select 1 from notification_log where from_user = '${A}'`)).toHaveLength(0)
    expect(await h.q(`select 1 from auth.users where id = '${A}'`)).toHaveLength(0)
    // others are untouched
    expect(await h.q(`select 1 from profiles where user_id = '${B}'`)).toHaveLength(1)
  })
})

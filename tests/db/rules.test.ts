import { describe, it, expect, beforeEach } from 'vitest'
import { freshDb, Harness, A, B, rejects } from './helpers'

let h: Harness
beforeEach(async () => {
  h = await freshDb()
})

/** Seed "a 12-day streak and 1 gem" at the start of the worked week (Monday 2 March 2026). */
async function seedWorkedWeek() {
  await h.now('2026-02-18T09:00:00Z')
  await h.signUp(A, 'Akash')
  await h.admin()
  for (let i = 0; i < 12; i++) {
    await h.db.query(
      `insert into day_results (user_id, local_date, status, streak_after, points, top_exercise)
       values ($1, date '2026-02-18' + $2::int, 'logged', $3, 20, 'walk')`,
      [A, i, i + 1],
    )
  }
  // the sign-up gem is the one gem held; last week's weekly gem found the balance full of nothing
  await h.db.query(
    `insert into gem_ledger (user_id, change, reason, earned_on, week_start) values ($1, 0, 'weekly', date '2026-02-23', date '2026-02-23')`,
    [A],
  )
}

async function status(at: string) {
  await h.now(at)
  await h.as(A)
  return h.rpc('get_status')
}

describe('streak and gem rules: the worked week from the PRD', () => {
  it('follows every day of the week', async () => {
    await seedWorkedWeek()
    expect((await status('2026-03-01T20:00:00Z')).streak.current).toBe(12)
    expect((await status('2026-03-01T20:00:00Z')).gems.balance).toBe(1)

    // Monday: weekly gem arrives, walks 2 km
    await h.now('2026-03-02T00:05:00Z')
    await h.admin()
    await h.db.query('select internal.grant_weekly_gems()')
    await h.now('2026-03-02T10:00:00Z')
    await h.log(A, 'walk', 2, '2026-03-02')
    let s = await status('2026-03-02T10:01:00Z')
    expect([s.streak.current, s.gems.balance]).toEqual([13, 2])

    // Tuesday: 3 sets of push-ups
    await h.now('2026-03-03T09:55:00Z')
    for (const reps of [12, 10, 10]) await h.log(A, 'pushups', reps, '2026-03-03')
    s = await status('2026-03-03T10:00:00Z')
    expect([s.streak.current, s.gems.balance]).toEqual([14, 2])

    // Wednesday: planned pause
    await h.now('2026-03-04T08:00:00Z')
    await h.as(A)
    s = await h.rpc('plan_pause', '2026-03-04')
    expect([s.streak.current, s.gems.balance]).toEqual([14, 1])

    // Thursday: forgets. Wednesday settles at noon and holds the streak.
    s = await status('2026-03-05T12:30:00Z')
    expect([s.streak.current, s.gems.balance]).toEqual([14, 1])

    // Friday noon: Thursday settles, auto-protect spends the last gem
    s = await status('2026-03-06T12:30:00Z')
    expect([s.streak.current, s.gems.balance]).toEqual([14, 0])
    const thu = s.days.find((d: any) => d.date === '2026-03-05')
    expect(thu.status).toBe('gem')
    expect(thu.gem_kind).toBe('auto')

    // Friday's squats are logged at 9am on Saturday, which is allowed until noon
    await h.now('2026-03-07T09:00:00Z')
    await h.log(A, 'squats', 15, '2026-03-06')
    s = await status('2026-03-07T09:01:00Z')
    expect([s.streak.current, s.gems.balance]).toEqual([15, 0])

    // Saturday: a 1 minute plank
    await h.now('2026-03-07T10:00:00Z')
    await h.log(A, 'plank', 60, '2026-03-07')
    s = await status('2026-03-07T10:01:00Z')
    expect(s.streak.current).toBe(16)

    // Sunday: nothing logged. The next weekly gem arrives Monday 00:00 but cannot cover Sunday.
    s = await status('2026-03-08T12:30:00Z')
    expect([s.streak.current, s.gems.balance]).toEqual([16, 0])
    await h.admin()
    await h.now('2026-03-09T00:05:00Z')
    await h.db.query('select internal.grant_weekly_gems()')
    s = await status('2026-03-09T12:30:00Z')
    expect(s.streak.current).toBe(0)
    expect(s.streak.longest).toBe(16)
    expect(s.days.find((d: any) => d.date === '2026-03-08').status).toBe('missed')
    expect(s.gems.balance).toBe(1)
  })

  it('settling the same days twice changes nothing', async () => {
    await seedWorkedWeek()
    await h.log(A, 'walk', 2, '2026-03-02').catch(() => {})
    await h.now('2026-03-10T12:30:00Z')
    await h.admin()
    const n1 = await h.one<any>('select internal.settle_user($1) n', [A])
    const snap1 = await h.q('select * from day_results order by local_date')
    const gems1 = await h.q('select * from gem_ledger order by id')
    const n2 = await h.one<any>('select internal.settle_user($1) n', [A])
    expect(n1.n).toBeGreaterThan(0)
    expect(n2.n).toBe(0)
    expect(await h.q('select * from day_results order by local_date')).toEqual(snap1)
    expect(await h.q('select * from gem_ledger order by id')).toEqual(gems1)
  })

  it('a planned pause comes back if you log anyway', async () => {
    await h.now('2026-03-02T08:00:00Z')
    await h.signUp(A, 'Akash')
    await h.as(A)
    let s = await h.rpc('plan_pause', '2026-03-02')
    expect(s.gems.balance).toBe(0)
    await h.log(A, 'walk', 3, '2026-03-02')
    s = await status('2026-03-02T09:00:00Z')
    expect(s.gems.balance).toBe(1) // shown straight away
    await h.now('2026-03-03T12:30:00Z')
    await h.as(A)
    s = await h.rpc('get_status')
    expect(s.gems.balance).toBe(1)
    expect(s.streak.current).toBe(1)
    expect(s.days[0].status).toBe('logged')
    expect(s.pauses).toEqual([])
  })

  it('a planned pause can be cancelled and the gem returns', async () => {
    await h.now('2026-03-02T08:00:00Z')
    await h.signUp(A, 'Akash')
    await h.as(A)
    await h.rpc('plan_pause', '2026-03-05')
    let s = await h.rpc('cancel_pause', '2026-03-05')
    expect(s.gems.balance).toBe(1)
    expect(s.pauses).toEqual([])
  })

  it('pauses need a gem and must fall in the next 7 days', async () => {
    await h.now('2026-03-02T08:00:00Z')
    await h.signUp(A, 'Akash')
    await h.as(A)
    await rejects(h.rpc('plan_pause', '2026-03-12'), 'next 7 days')
    await rejects(h.rpc('plan_pause', '2026-03-01'), 'next 7 days')
    await h.rpc('plan_pause', '2026-03-09')
    await rejects(h.rpc('plan_pause', '2026-03-03'), 'No gem')
  })

  it('auto-protect can be turned off', async () => {
    await h.now('2026-03-02T08:00:00Z')
    await h.signUp(A, 'Akash')
    await h.log(A, 'walk', 1, '2026-03-02')
    await h.as(A)
    await h.rpc('save_profile', null, null, null, null, false)
    await h.now('2026-03-04T12:30:00Z') // 3 March missed
    await h.as(A)
    const s = await h.rpc('get_status')
    expect(s.days.find((d: any) => d.date === '2026-03-03').status).toBe('missed')
    expect(s.gems.balance).toBe(1)
    expect(s.streak.current).toBe(0)
  })

  it('caps the gem balance at 4', async () => {
    await h.now('2026-03-02T08:00:00Z')
    await h.signUp(A, 'Akash')
    await h.admin()
    for (let w = 1; w <= 8; w++) {
      await h.now(`2026-03-${String(2 + 7 * w).padStart(2, '0')}T00:05:00Z`.replace('2026-03-4', '2026-04-').replace('2026-03-5', '2026-04-'))
    }
    // simpler: step by real Mondays
    const mondays = ['2026-03-09', '2026-03-16', '2026-03-23', '2026-03-30', '2026-04-06', '2026-04-13']
    for (const m of mondays) {
      await h.now(`${m}T00:05:00Z`)
      await h.db.query('select internal.grant_weekly_gems()')
    }
    expect((await h.one<any>('select internal.gem_balance($1) b', [A])).b).toBe(4)
    // a direct insert past the cap is refused too
    await rejects(
      h.db.query(`insert into gem_ledger (user_id, change, reason, earned_on) values ($1, 1, 'refund', current_date)`, [A]),
      'between 0 and 4',
    )
  })

  it('a gem cannot cover a day before it was earned', async () => {
    await h.now('2026-03-02T08:00:00Z')
    await h.signUp(A, 'Akash') // joined Monday 2 March: the sign-up gem is earned on 2 March
    await h.admin()
    // add a gem that is only earned on 4 March, and spend the sign-up gem on 3 March
    await h.db.query(`insert into gem_ledger (user_id, change, reason, earned_on, covers_date) values ($1,-1,'auto',date '2026-03-03',date '2026-03-03')`, [A])
    await h.db.query(`insert into gem_ledger (user_id, change, reason, earned_on) values ($1,1,'refund',date '2026-03-04')`, [A])
    const u = await h.one<any>('select internal.gems_usable($1, $2::date) n', [A, '2026-03-03'])
    expect(u.n).toBe(0)
    const v = await h.one<any>('select internal.gems_usable($1, $2::date) n', [A, '2026-03-04'])
    expect(v.n).toBe(1)
  })
})

describe('time zones, clock changes and year ends', () => {
  async function dailyStreak(tz: string, from: string, days: number, hourUtc: string) {
    await h.now(`${from}T${hourUtc}:00Z`)
    await h.signUp(A, 'Akash', tz)
    for (let i = 0; i < days; i++) {
      const d = new Date(Date.parse(`${from}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10)
      await h.now(`${d}T${hourUtc}:00Z`)
      await h.log(A, 'walk', 1, d)
    }
  }

  it('keeps the streak across the UK clocks going forward', async () => {
    await dailyStreak('Europe/London', '2026-03-26', 6, '10:00') // 26 Mar to 31 Mar, clocks change 29 Mar
    await h.now('2026-04-01T09:00:00Z')
    await h.as(A)
    const s = await h.rpc('get_status')
    expect(s.streak.current).toBe(6)
    expect(s.days.every((d: any) => d.status === 'logged')).toBe(true)
  })

  it('keeps the streak over New Year', async () => {
    await dailyStreak('Europe/London', '2026-12-29', 5, '10:00') // 29 Dec to 2 Jan
    await h.now('2027-01-03T09:00:00Z')
    await h.as(A)
    const s = await h.rpc('get_status')
    expect(s.streak.current).toBe(5)
  })

  it('works in India time, where the date turns over at 18:30 UTC', async () => {
    await h.now('2026-03-02T04:00:00Z')
    await h.signUp(A, 'Asha', 'Asia/Kolkata') // 09:30 on 2 March in India
    await h.log(A, 'walk', 2, '2026-03-02')
    await h.now('2026-03-02T19:00:00Z') // already 3 March 00:30 in India
    await h.as(A)
    const s = await h.rpc('get_status')
    expect(s.today).toBe('2026-03-03')
    await h.log(A, 'walk', 2, '2026-03-03')
    await rejects(h.log(A, 'walk', 2, '2026-03-02').then(() => h.log(A, 'walk', 90, '2026-03-02')), 'daily limit')
  })

  it('a time zone change waits until the next day', async () => {
    await h.now('2026-03-02T10:00:00Z')
    await h.signUp(A, 'Akash', 'Europe/London')
    await h.log(A, 'walk', 1, '2026-03-02')
    await h.as(A)
    let s = await h.rpc('save_profile', null, null, 'America/New_York')
    expect(s.profile.timezone).toBe('Europe/London')
    expect(s.profile.pending_tz).toBe('America/New_York')
    s = await status('2026-03-02T23:00:00Z')
    expect(s.profile.timezone).toBe('Europe/London')
    s = await status('2026-03-03T09:00:00Z') // next day in London: switches
    expect(s.profile.timezone).toBe('America/New_York')
    expect(s.profile.pending_tz).toBeNull()
    s = await status('2026-03-05T09:00:00Z')
    expect(s.days.map((d: any) => d.date)).toEqual(['2026-03-02', '2026-03-03'])
  })
})

describe('logging', () => {
  beforeEach(async () => {
    await h.now('2026-03-02T10:00:00Z')
    await h.signUp(A, 'Akash')
  })

  it('saves a retried set once', async () => {
    const id = h.uuid()
    await h.as(A)
    expect((await h.rpc('log_set', id, 'pushups', 12, '2026-03-02')).duplicate).toBe(false)
    expect((await h.rpc('log_set', id, 'pushups', 12, '2026-03-02')).duplicate).toBe(true)
    const rows = await h.q('select * from workout_sets')
    expect(rows).toHaveLength(1)
  })

  it('numbers sets per exercise and rounds walking to the metre', async () => {
    await h.log(A, 'pushups', 12, '2026-03-02')
    await h.log(A, 'pushups', 10, '2026-03-02')
    await h.log(A, 'walk', 3.2494, '2026-03-02')
    const rows = await h.q('select exercise_id, set_no, value from workout_sets order by exercise_id, set_no')
    expect(rows.map((r: any) => [r.exercise_id, r.set_no, Number(r.value)])).toEqual([
      ['pushups', 1, 12], ['pushups', 2, 10], ['walk', 1, 3.249],
    ])
  })

  it('rejects impossible values', async () => {
    await rejects(h.log(A, 'walk', 61, '2026-03-02'), 'daily limit')
    await rejects(h.log(A, 'plank', 3601, '2026-03-02'), 'daily limit')
    await rejects(h.log(A, 'pushups', 1001, '2026-03-02'), 'daily limit')
    await rejects(h.log(A, 'squats', 0, '2026-03-02'), 'above zero')
    await rejects(h.log(A, 'squats', -4, '2026-03-02'), /above zero|violates/)
    await rejects(h.log(A, 'situps', 10, '2026-03-02'), 'Unknown exercise')
    await h.log(A, 'walk', 59.9, '2026-03-02')
    await rejects(h.log(A, 'walk', 0.2, '2026-03-02'), 'daily limit')
  })

  it('only opens today, and yesterday until noon', async () => {
    await rejects(h.log(A, 'walk', 1, '2026-03-04'), 'closed') // the future
    await rejects(h.log(A, 'walk', 1, '2026-02-28'), 'closed')
    await h.now('2026-03-03T11:59:00Z')
    await h.log(A, 'walk', 1, '2026-03-02') // yesterday, before noon: fine
    await h.now('2026-03-03T12:01:00Z')
    await rejects(h.log(A, 'walk', 1, '2026-03-02'), 'closed')
    await h.as(A)
    const set = (await h.q<any>('select id from workout_sets limit 1'))[0]
    await rejects(h.rpc('delete_set', set.id), 'closed')
    await rejects(h.rpc('update_set', set.id, 5), 'closed')
  })

  it('edits and deletes sets for an open day', async () => {
    const id = h.uuid()
    await h.as(A)
    await h.rpc('log_set', id, 'squats', 10, '2026-03-02')
    await h.rpc('update_set', id, 25)
    expect(Number((await h.one<any>('select value from workout_sets where id = $1', [id])).value)).toBe(25)
    await h.rpc('delete_set', id)
    expect(await h.q('select * from workout_sets')).toHaveLength(0)
  })

  it('scores days with the PRD weights and caps at 100', async () => {
    await h.log(A, 'walk', 3, '2026-03-02')
    for (const r of [12, 12, 12]) await h.log(A, 'pushups', r, '2026-03-02')
    await h.log(A, 'plank', 120, '2026-03-02')
    for (const r of [15, 15, 15]) await h.log(A, 'squats', r, '2026-03-02')
    await h.admin()
    const p = await h.one<any>('select internal.day_points($1, $2::date) p', [A, '2026-03-02'])
    expect(Number(p.p)).toBe(76) // 30 + 18 + 10 + 18
    await h.log(A, 'walk', 20, '2026-03-02')
    await h.admin()
    const q = await h.one<any>('select internal.day_points($1, $2::date) p', [A, '2026-03-02'])
    expect(Number(q.p)).toBe(100)
  })

  it('picks the top exercise for the stone', async () => {
    await h.log(A, 'walk', 1, '2026-03-02') // 10
    await h.log(A, 'pushups', 40, '2026-03-02') // 20
    await h.admin()
    const t = await h.one<any>('select internal.day_top($1, $2::date) t', [A, '2026-03-02'])
    expect(t.t).toBe('pushups')
  })

  it('reports weekly totals and personal bests', async () => {
    await h.log(A, 'walk', 3, '2026-03-02')
    await h.log(A, 'pushups', 20, '2026-03-02')
    await h.as(A)
    const p = await h.rpc('get_progress', 4)
    expect(p.weeks).toHaveLength(4)
    const last = p.weeks.at(-1)
    expect(last.week_start).toBe('2026-03-02')
    expect(Number(last.totals.walk)).toBe(3)
    expect(Number(p.bests.pushups)).toBe(20)
  })
})

import { describe, it, expect, beforeEach } from 'vitest'
import { freshDb, Harness, A, B, C, rejects } from './helpers'

let h: Harness
const D = '00000000-0000-4000-8000-00000000000d'
const E = '00000000-0000-4000-8000-00000000000e'

async function plan(at: string) {
  await h.now(at)
  await h.service()
  const rows = await h.q<any>('select public.plan_notifications() r')
  return rows.map((r) => r.r)
}
async function addPush(user: string) {
  await h.as(user)
  await h.rpc('save_push_subscription', `https://push.example/${user}`, 'p256dh-key', 'auth-key', 'test')
}
async function befriendDirect(a: string, b: string) {
  await h.admin()
  const [x, y] = a < b ? [a, b] : [b, a]
  await h.db.query('insert into friendships (user_a, user_b) values ($1, $2)', [x, y])
}

beforeEach(async () => {
  h = await freshDb()
  await h.now('2026-03-01T08:00:00Z') // a Sunday
  await h.signUp(A, 'Akash')
  await addPush(A)
  await h.as(A)
  await h.rpc('save_schedule', { '1': '07:30', '2': '07:30', '3': '07:30', '4': '07:30', '5': '07:30', '6': '07:30', '7': '07:30' })
})

describe('workout-time message', () => {
  it('goes out once, at the planned time, and not twice', async () => {
    expect(await plan('2026-03-02T07:25:00Z')).toHaveLength(0)
    const first = await plan('2026-03-02T07:31:00Z')
    expect(first).toHaveLength(1)
    expect(first[0].endpoint).toBe(`https://push.example/${A}`)
    expect(first[0].title).toMatch(/\p{Extended_Pictographic}/u)
    expect(first[0].title).not.toMatch(/\{\w+\}/)
    expect(first[0].type).toBe('workout')
    expect(first[0].url).toBe('/?log=1')
    expect(first[0].body).not.toMatch(/\{\w+\}/) // every placeholder is filled
    expect(await plan('2026-03-02T07:36:00Z')).toHaveLength(0)
  })

  it('uses 18:00 when no time is set', async () => {
    await h.as(A)
    await h.rpc('save_schedule', { '1': '' })
    expect(await plan('2026-03-02T07:31:00Z')).toHaveLength(0)
    expect(await plan('2026-03-02T18:02:00Z')).toHaveLength(1)
  })

  it('does not repeat a message for 14 days', async () => {
    const ids: number[] = []
    for (let day = 0; day < 15; day++) {
      const d = new Date(Date.UTC(2026, 2, 2 + day)).toISOString().slice(0, 10)
      const out = await plan(`${d}T07:31:00Z`)
      expect(out).toHaveLength(1)
      await h.admin()
      const row = await h.one<any>('select template_id from notification_log order by id desc limit 1')
      ids.push(row.template_id)
    }
    expect(new Set(ids.slice(0, 14)).size).toBe(14)
  })

  it('follows the chosen tone', async () => {
    await h.as(A)
    await h.rpc('save_prefs', 'coach')
    await plan('2026-03-02T07:31:00Z')
    await h.admin()
    const t = await h.one<any>(`select m.tone, m.type from notification_log n join message_templates m on m.id = n.template_id`)
    expect(t).toEqual({ tone: 'coach', type: 'workout' })
  })

  it('says well done when already logged, and rest on a paused day', async () => {
    await h.now('2026-03-02T07:00:00Z')
    await h.log(A, 'walk', 2, '2026-03-02')
    await plan('2026-03-02T07:31:00Z')
    await h.admin()
    expect((await h.one<any>(`select m.type from notification_log n join message_templates m on m.id = n.template_id`)).type).toBe('done')

    await h.now('2026-03-03T07:00:00Z')
    await h.as(A)
    await h.rpc('plan_pause', '2026-03-03')
    await plan('2026-03-03T07:31:00Z')
    await h.admin()
    const t = await h.one<any>(`select m.type from notification_log n join message_templates m on m.id = n.template_id order by n.id desc limit 1`)
    expect(t.type).toBe('rest')
  })

  it('still reminds when the workout time falls inside quiet hours', async () => {
    await h.as(A)
    await h.rpc('save_schedule', { '1': '06:00' })
    expect(await plan('2026-03-02T06:02:00Z')).toHaveLength(1)
  })

  it('can be switched off', async () => {
    await h.as(A)
    await h.rpc('save_prefs', null, null, null, ['risk'])
    expect(await plan('2026-03-02T07:31:00Z')).toHaveLength(0)
  })

  it('follows the user time zone', async () => {
    await h.now('2026-03-01T08:00:00Z')
    await h.signUp(B, 'Asha', 'Asia/Kolkata')
    await addPush(B)
    await h.as(B)
    await h.rpc('save_schedule', { '1': '07:30' })
    const out = await plan('2026-03-02T02:05:00Z') // 07:35 in India
    expect(out.map((r) => r.user_id)).toEqual([B])
  })

  it('adds last week result to Monday messages', async () => {
    await h.signUp(B, 'Asha')
    await befriendDirect(A, B)
    await h.now('2026-03-01T10:00:00Z')
    await h.log(B, 'walk', 10, '2026-03-01') // 100 points
    await h.log(A, 'walk', 4, '2026-03-01') // 40 points
    const out = await plan('2026-03-02T07:31:00Z')
    expect(out).toHaveLength(1)
    expect(out[0].body).toMatch(/2nd/)
    expect(out[0].body).toMatch(/60/)
  })

  it('tells the winner they won', async () => {
    await h.signUp(B, 'Asha')
    await befriendDirect(A, B)
    await h.now('2026-03-01T10:00:00Z')
    await h.log(A, 'walk', 9, '2026-03-01')
    await h.log(B, 'walk', 1, '2026-03-01')
    const out = await plan('2026-03-02T07:31:00Z')
    await h.admin()
    const t = await h.q<any>(`select m.type from notification_log n join message_templates m on m.id = n.template_id`)
    expect(t[0].type).toBe('workout')
    expect(out[0].body.split(' ').length).toBeGreaterThan(8)
    expect(t).toHaveLength(1)
  })
})

describe('evening warning', () => {
  async function withStreak() {
    await h.now('2026-03-02T10:00:00Z')
    await h.log(A, 'walk', 1, '2026-03-02')
    await h.now('2026-03-03T10:00:00Z')
    await h.log(A, 'walk', 1, '2026-03-03')
  }
  it('is sent at 20:30 only when the streak is at risk', async () => {
    await withStreak()
    await plan('2026-03-04T07:31:00Z') // the morning message
    const out = await plan('2026-03-04T20:35:00Z')
    expect(out).toHaveLength(1)
    expect(out[0].body).not.toMatch(/\{\w+\}/)
    expect(out[0].body.length).toBeGreaterThan(10)
    expect(await plan('2026-03-04T20:40:00Z')).toHaveLength(0)
  })
  it('is cancelled by a late log', async () => {
    await withStreak()
    await h.now('2026-03-04T20:10:00Z')
    await h.log(A, 'plank', 60, '2026-03-04')
    expect(await plan('2026-03-04T20:35:00Z')).toHaveLength(0)
  })
  it('is not sent when there is no streak to lose', async () => {
    expect(await plan('2026-03-04T20:35:00Z')).toHaveLength(0)
  })
  it('is not sent on a paused day', async () => {
    await withStreak()
    await h.now('2026-03-04T08:00:00Z')
    await h.as(A)
    await h.rpc('plan_pause', '2026-03-04')
    await plan('2026-03-04T08:00:00Z')
    expect((await plan('2026-03-04T20:35:00Z')).filter((r) => /streak|set|plank/i.test(r.body)).length).toBe(0)
  })
  it('respects quiet hours', async () => {
    await withStreak()
    await h.as(A)
    await h.rpc('save_prefs', null, '20:00', '07:00')
    expect(await plan('2026-03-04T20:35:00Z')).toHaveLength(0)
  })
})

describe('gem used message', () => {
  it('is sent the next morning after auto-protect spends a gem', async () => {
    await h.now('2026-03-01T10:00:00Z')
    await h.log(A, 'walk', 1, '2026-03-01')
    await h.now('2026-03-02T10:00:00Z')
    await h.log(A, 'walk', 1, '2026-03-02')
    // 3 March missed, settled at noon on the 4th
    await h.now('2026-03-04T13:00:00Z')
    await h.as(A)
    await h.rpc('get_status')
    const early = await plan('2026-03-04T07:00:00Z')
    expect(early.filter((r) => r.body).length).toBe(0)
    const out = await plan('2026-03-04T13:05:00Z')
    expect(out).toHaveLength(1)
    await h.admin()
    const t = await h.one<any>(`select m.type, n.type nt, n.local_date::text d from notification_log n join message_templates m on m.id = n.template_id`)
    expect(t.nt).toBe('gem')
    expect(t.type).toBe('gem')
    expect(t.d).toBe('2026-03-03')
    expect(await plan('2026-03-04T13:10:00Z')).toHaveLength(0)
  })
})

describe('daily limit and nudges', () => {
  it('sends no more than 3 messages a day, nudges included', async () => {
    for (const u of [B, C, D, E]) {
      await h.now('2026-03-01T08:00:00Z')
      await h.signUp(u, 'Friend' + u.slice(-1))
      await befriendDirect(A, u)
    }
    for (const u of [B, C, D, E]) {
      await h.now('2026-03-02T08:00:00Z')
      await h.as(u)
      expect((await h.rpc('nudge', A)).ok).toBe(true)
    }
    const out = await plan('2026-03-02T09:00:00Z')
    expect(out).toHaveLength(3)
    // the workout message at 07:30 would have been the 4th, and today it is the last one the cap blocks
    const out2 = await plan('2026-03-02T09:30:00Z')
    expect(out2).toHaveLength(0)
  })

  it('holds a nudge during quiet hours and delivers it after', async () => {
    await h.signUp(B, 'Asha')
    await befriendDirect(A, B)
    await h.now('2026-03-02T23:00:00Z')
    await h.as(B)
    expect((await h.rpc('nudge', A)).ok).toBe(true)
    expect(await plan('2026-03-02T23:05:00Z')).toHaveLength(0)
    await h.now('2026-03-03T07:05:00Z')
    expect((await plan('2026-03-03T07:05:00Z')).filter((r) => r.type === 'nudge' && r.title.includes('Asha'))).toHaveLength(1)
  })

  it('names the friend who nudged', async () => {
    await h.signUp(B, 'Asha')
    await befriendDirect(A, B)
    await h.now('2026-03-02T09:00:00Z')
    await h.as(B)
    await h.rpc('nudge', A)
    const out = await plan('2026-03-02T09:05:00Z')
    expect(out[0].title).toContain('Asha')
    expect(out[0].type).toBe('nudge')
  })
})

describe('devices', () => {
  it('sends to every device a user has and removes ones the push service reports gone', async () => {
    await h.as(A)
    await h.rpc('save_push_subscription', 'https://push.example/second', 'k2', 'a2')
    const out = await plan('2026-03-02T07:31:00Z')
    expect(out).toHaveLength(2)
    await h.service()
    const gone = out.find((r) => r.endpoint.endsWith('second'))
    await h.db.query('select public.mark_notification($1, false, $2, true)', [gone.log_id, gone.sub_id])
    await h.admin()
    expect(await h.q('select * from push_subscriptions')).toHaveLength(1)
  })

  it('sends nothing to someone with no device', async () => {
    await h.as(A)
    await h.rpc('remove_push_subscription', `https://push.example/${A}`)
    expect(await plan('2026-03-02T07:31:00Z')).toHaveLength(0)
  })
})

describe('message list', () => {
  const NEED = { workout: 15, done: 4, rest: 4, risk: 6, gem: 4, nudge: 6, weekly: 3, weekly_top: 2 }

  it('has enough of every type in every tone, each with one title and known placeholders', async () => {
    await h.admin()
    const all = await h.q<any>('select * from message_templates')
    for (const [type, n] of Object.entries(NEED)) for (const tone of ['friendly', 'cheeky', 'coach']) {
      const set = all.filter((m) => m.type === type && m.tone === tone)
      expect(set.length, `${type} ${tone}`).toBeGreaterThanOrEqual(n)
      // someone on day 0 must still have something to receive
      expect(set.some((m) => m.min_streak === 0), `${type} ${tone}`).toBe(true)
    }
    for (const m of all) {
      const whole = `${m.title ?? ''} ${m.text}`
      expect(!!m.title, whole).toBe(!m.type.startsWith('weekly'))
      expect(whole).toMatch(/\p{Extended_Pictographic}/u)
      const allowed = m.type === 'nudge' ? ['friend'] : m.type.startsWith('weekly') ? ['rank', 'gap'] : ['name', 'streak', 'next', 'gems']
      for (const [, k] of whole.matchAll(/\{(\w+)\}/g)) expect(allowed, whole).toContain(k)
      if (m.type === 'nudge') expect(m.title).toContain('{friend}')
      if (m.type === 'weekly') for (const k of ['{rank}', '{gap}']) expect(m.text).toContain(k)
      if (/\{streak\} days/.test(whole)) expect(m.min_streak, whole).toBeGreaterThanOrEqual(2)
      expect(whole).not.toMatch(/calorie|fat|\bslim|\bdiet|guilt|lazy|ashamed/i)
    }
    expect(new Set(all.map((m) => `${m.title}|${m.text}`)).size).toBe(all.length)
  })

  it('never talks about a streak someone does not have yet', async () => {
    await h.admin()
    const seen = new Set<string>()
    for (let i = 0; i < 60; i++) seen.add((await h.one<any>(`select title || ' ' || text t from internal.pick_template($1, 'workout', 'cheeky', date '2026-03-02', 0)`, [A])).t)
    expect(seen.size).toBeGreaterThan(5)
    for (const t of seen) expect(t).not.toMatch(/\{streak\}/)
  })

  it('keeps the title with the message in the log', async () => {
    const out = await plan('2026-03-02T07:31:00Z')
    await h.admin()
    expect(await h.one<any>('select title, body from notification_log')).toEqual({ title: out[0].title, body: out[0].body })
  })
})

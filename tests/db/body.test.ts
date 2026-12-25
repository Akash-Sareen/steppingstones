import { beforeEach, describe, expect, it } from 'vitest'
import { A, B, freshDb, Harness, rejects } from './helpers'

let h: Harness
beforeEach(async () => {
  h = await freshDb()
  await h.now('2026-03-02T10:00:00Z')
  await h.signUp(A, 'Akash')
  await h.signUp(B, 'Asha')
  await h.as(A)
  const { code } = await h.rpc('create_invite')
  await h.as(B)
  await h.rpc('redeem_invite', code)
  await h.as(A)
})

const patch = (p: object) => h.rpc('save_body', JSON.stringify(p))

describe('units, height and weight', () => {
  it('starts with km and calories off', async () => {
    const b = await h.rpc('get_body')
    expect(b.settings).toMatchObject({ walk_unit: 'km', weight_unit: 'kg', calories_on: false, height_cm: null })
    expect(b.weights).toEqual([])
  })

  it('changes only what is sent, and null clears a value', async () => {
    await patch({ walk_unit: 'steps', steps_per_km: 1320, height_cm: 175 })
    let b = await patch({ calories_on: true })
    expect(b.settings).toMatchObject({ walk_unit: 'steps', steps_per_km: 1320, height_cm: 175, calories_on: true })
    b = await patch({ steps_per_km: null, user_id: B })
    expect(b.settings).toMatchObject({ steps_per_km: null, height_cm: 175 })
    await rejects(patch({ height_cm: 20 }), 'check constraint')
    await rejects(patch({ walk_unit: 'yards' }), 'check constraint')
  })

  it('keeps one weight a day and refuses bad ones', async () => {
    await h.rpc('save_weight', '2026-03-01', 72.6)
    await h.rpc('save_weight', '2026-03-02', 72.4)
    let b = await h.rpc('save_weight', '2026-03-02', 72.2)
    expect(b.weights.map((w: any) => [w.date, Number(w.kg)])).toEqual([['2026-03-01', 72.6], ['2026-03-02', 72.2]])
    await rejects(h.rpc('save_weight', '2026-03-03', 72), 'future')
    await rejects(h.rpc('save_weight', '2026-03-02', 5), 'Check that number')
    b = await h.rpc('delete_weight', '2026-03-01')
    expect(b.weights).toHaveLength(1)
  })

  it('is never visible to a friend', async () => {
    await patch({ height_cm: 181, birth_year: 1994, sex: 'female' })
    await h.rpc('save_weight', '2026-03-02', 63.3)
    await h.as(B)
    expect(await h.q('select * from body_settings where user_id = $1', [A])).toHaveLength(0)
    expect(await h.q('select * from body_weights where user_id = $1', [A])).toHaveLength(0)
    expect((await h.rpc('get_body')).weights).toEqual([])
    await h.rpc('delete_weight', '2026-03-02') // only ever removes your own
    const seen = JSON.stringify(await h.rpc('friends_overview'))
    for (const secret of ['181', '1994', '63.3', 'female']) expect(seen).not.toContain(secret)
    await rejects(h.db.query(`insert into body_weights values ($1, date '2026-03-02', 70)`, [A]), 'permission denied')
    await h.as(A)
    expect((await h.rpc('get_body')).weights).toHaveLength(1)
  })

  it('is in the download and goes with the account', async () => {
    await patch({ height_cm: 181 })
    await h.rpc('save_weight', '2026-03-02', 63.3)
    const data = await h.rpc('export_my_data')
    expect(data.body.settings.height_cm).toBe(181)
    expect(data.body.weights).toHaveLength(1)
    await h.rpc('delete_my_account')
    await h.admin()
    expect(await h.q('select * from body_settings where user_id = $1', [A])).toHaveLength(0)
    expect(await h.q('select * from body_weights where user_id = $1', [A])).toHaveLength(0)
  })

  it('is closed to a signed-out visitor', async () => {
    await h.admin()
    await h.db.exec('set role anon')
    await rejects(h.rpc('get_body'), 'permission denied')
    await rejects(h.rpc('save_weight', '2026-03-02', 70), 'permission denied')
  })
})

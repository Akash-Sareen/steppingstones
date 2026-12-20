import { PGlite } from '@electric-sql/pglite'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const MIGRATIONS = join(__dirname, '../../supabase/migrations')

// Stand-ins for the parts of Supabase the migrations rely on.
const SUPABASE_STUBS = `
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
grant usage on schema public to anon, authenticated, service_role;
grant usage on schema auth to anon, authenticated, service_role;
grant select on auth.users to authenticated;
`

// Tests replace the one clock function so time can be set.
const TEST_CLOCK = `
create or replace function internal.clock() returns timestamptz language sql stable as $$
  select coalesce(nullif(current_setting('test.now', true), '')::timestamptz, now()) $$;
`

export async function freshDb() {
  const db = new PGlite()
  await db.exec(SUPABASE_STUBS)
  for (const f of readdirSync(MIGRATIONS).filter((n) => n.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'))
  }
  await db.exec(TEST_CLOCK)
  return new Harness(db)
}

export class Harness {
  constructor(public db: PGlite) {}

  async now(iso: string) {
    await this.db.query(`select set_config('test.now', $1, false)`, [iso])
  }
  /** Run as a signed-in user, the way the app does. */
  async as(userId: string) {
    await this.db.exec('reset role')
    await this.db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId])
    await this.db.exec('set role authenticated')
  }
  async admin() {
    await this.db.exec('reset role')
  }
  async service() {
    await this.db.exec('reset role')
    await this.db.exec('set role service_role')
  }
  async q<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    return (await this.db.query<T>(sql, params)).rows
  }
  async one<T = any>(sql: string, params: any[] = []): Promise<T> {
    return (await this.q<T>(sql, params))[0]
  }
  async rpc(fn: string, ...args: any[]) {
    const ph = args.map((_, i) => `$${i + 1}`).join(',')
    const r = await this.one<any>(`select public.${fn}(${ph}) as r`, args)
    return r.r
  }
  /** Create the auth row and finish sign-up. */
  async signUp(id: string, name: string, tz = 'Europe/London') {
    await this.admin()
    await this.db.query('insert into auth.users (id) values ($1) on conflict do nothing', [id])
    await this.as(id)
    return this.rpc('complete_signup', name, null, tz)
  }
  uuid() {
    return crypto.randomUUID()
  }
  async log(user: string, exercise: string, value: number, date: string, id = crypto.randomUUID()) {
    await this.as(user)
    return this.rpc('log_set', id, exercise, value, date)
  }
}

export const A = '00000000-0000-4000-8000-00000000000a'
export const B = '00000000-0000-4000-8000-00000000000b'
export const C = '00000000-0000-4000-8000-00000000000c'

export async function rejects(p: Promise<unknown>, text: string | RegExp) {
  let msg = ''
  try {
    await p
  } catch (e: any) {
    msg = String(e.message ?? e)
  }
  if (!msg) throw new Error('expected an error but the call succeeded')
  if (typeof text === 'string' ? !msg.includes(text) : !text.test(msg)) {
    throw new Error(`expected error matching ${text}, got: ${msg}`)
  }
}

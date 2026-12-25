import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js'
import { SUPABASE_KEY, SUPABASE_URL } from '../config'
import type { Board, Body, Prefs, Progress, SessionInfo, SetRow, Status } from '../types'
import type { Api, NewSet, ProfilePatch } from './api'

function toSession(s: Session | null): SessionInfo | null {
  if (!s) return null
  const m = (s.user.user_metadata ?? {}) as Record<string, string | undefined>
  return {
    userId: s.user.id,
    email: s.user.email ?? null,
    name: m.full_name ?? m.name ?? null,
    avatar: m.avatar_url ?? m.picture ?? null,
  }
}

export function createSupabaseApi(): Api {
  const sb: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  })

  async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
    const { data, error } = await sb.rpc(fn, args)
    if (error) throw new Error(error.message)
    return data as T
  }

  return {
    mode: 'supabase',
    async getSession() {
      const { data } = await sb.auth.getSession()
      return toSession(data.session)
    },
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange((_e, s) => cb(toSession(s)))
      return () => data.subscription.unsubscribe()
    },
    async signInWithGoogle() {
      const { error } = await sb.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin + '/', queryParams: { prompt: 'select_account' } },
      })
      if (error) throw new Error(error.message)
    },
    async signOut() {
      await sb.auth.signOut()
    },

    getStatus: () => rpc<Status>('get_status'),
    completeSignup: (name, avatar, tz) => rpc<Status>('complete_signup', { p_name: name, p_avatar: avatar, p_tz: tz }),
    saveProfile: (p: ProfilePatch) =>
      rpc<Status>('save_profile', {
        p_name: p.name ?? null, p_avatar: p.avatar ?? null, p_tz: p.tz ?? null,
        p_share_totals: p.shareTotals ?? null, p_auto_protect: p.autoProtect ?? null,
      }),

    async logSet(s: NewSet) {
      await rpc('log_set', { p_id: s.id, p_exercise: s.exercise, p_value: s.value, p_local_date: s.local_date })
    },
    async updateSet(id, value) {
      await rpc('update_set', { p_id: id, p_value: value })
    },
    async deleteSet(id) {
      await rpc('delete_set', { p_id: id })
    },
    planPause: (date) => rpc<Status>('plan_pause', { p_date: date }),
    cancelPause: (date) => rpc<Status>('cancel_pause', { p_date: date }),

    saveSchedule: (times) => rpc<Status>('save_schedule', { p_times: times }),
    savePrefs: (p: Partial<Prefs>) =>
      rpc<Status>('save_prefs', {
        p_tone: p.tone ?? null, p_quiet_start: p.quiet_start ?? null, p_quiet_end: p.quiet_end ?? null,
        p_types_on: p.types_on ?? null,
      }),
    async savePush(sub, ua) {
      await rpc('save_push_subscription', { p_endpoint: sub.endpoint, p_p256dh: sub.p256dh, p_auth: sub.auth, p_ua: ua })
    },
    async removePush(endpoint) {
      await rpc('remove_push_subscription', { p_endpoint: endpoint })
    },

    async getSets(from, to) {
      const { data, error } = await sb.from('workout_sets')
        .select('id, exercise:exercise_id, value, local_date, set_no, logged_at')
        .gte('local_date', from).lte('local_date', to).order('logged_at')
      if (error) throw new Error(error.message)
      return (data ?? []).map((r) => ({ ...r, value: Number(r.value) })) as SetRow[]
    },
    getProgress: (weeks) => rpc<Progress>('get_progress', { p_weeks: weeks }),
    friends: (weekStart) => rpc<Board>('friends_overview', { p_week_start: weekStart ?? null }),
    createInvite: () => rpc('create_invite'),
    redeemInvite: (code) => rpc('redeem_invite', { p_code: code }),
    async removeFriend(id) {
      await rpc('remove_friend', { p_friend: id })
    },
    async blockFriend(id) {
      await rpc('block_friend', { p_friend: id })
    },
    nudge: (id) => rpc('nudge', { p_friend: id }),

    getBody: () => rpc<Body>('get_body'),
    saveBody: (p) => rpc<Body>('save_body', { p_patch: p }),
    saveWeight: (date, kg) => rpc<Body>('save_weight', { p_date: date, p_kg: kg }),
    deleteWeight: (date) => rpc<Body>('delete_weight', { p_date: date }),

    exportData: () => rpc('export_my_data'),
    async deleteAccount() {
      await rpc('delete_my_account')
      await sb.auth.signOut()
    },
  }
}

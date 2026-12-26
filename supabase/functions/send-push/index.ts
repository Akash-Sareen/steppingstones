// Sends the reminders that are due. Called every 5 minutes by pg_cron (see supabase/schedule.sql).
// plan_notifications() decides what is due and claims each message first, so nothing is sent twice.
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const CRON_SECRET = Deno.env.get('CRON_SECRET')!
webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com',
  Deno.env.get('VAPID_PUBLIC_KEY')!,
  Deno.env.get('VAPID_PRIVATE_KEY')!,
)

function same(a: string, b: string) {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

type Row = {
  log_id: number; user_id: string; sub_id: string; endpoint: string
  p256dh: string; auth: string; type?: string; title: string; body: string; url: string
}

Deno.serve(async (req) => {
  if (!CRON_SECRET || !same(req.headers.get('x-cron-secret') ?? '', CRON_SECRET)) {
    return new Response('Unauthorized', { status: 401 })
  }
  const sb = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })

  const { data, error } = await sb.rpc('plan_notifications')
  if (error) {
    console.error('plan_notifications failed', error.message)
    return new Response(error.message, { status: 500 })
  }
  const rows = (data ?? []) as Row[]
  let sent = 0, failed = 0, removed = 0

  for (const r of rows) {
    try {
      await webpush.sendNotification(
        { endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } },
        // The lock screen shows the message only. No exercise numbers are ever put in a push.
        JSON.stringify({ title: r.title, body: r.body, url: r.url, tag: `ss-${r.log_id}`, kind: r.type }),
        // 'normal' lets Android hold a message back while the phone is asleep, and these are timed reminders
        { TTL: 60 * 60 * 3, urgency: 'high' },
      )
      await sb.rpc('mark_notification', { p_log_id: r.log_id, p_ok: true, p_sub_id: r.sub_id })
      sent++
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode
      const gone = status === 404 || status === 410 // the push service says this device is gone
      await sb.rpc('mark_notification', { p_log_id: r.log_id, p_ok: false, p_sub_id: r.sub_id, p_gone: gone })
      gone ? removed++ : failed++
      if (!gone) console.error('push failed', status, (e as Error).message)
    }
  }
  return Response.json({ due: rows.length, sent, failed, removed })
})

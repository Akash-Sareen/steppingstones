---
title: API
nav_order: 4
---

# API
{: .no_toc }

The API is a set of Postgres functions that Supabase exposes over HTTPS. The app calls them through `@supabase/supabase-js` in `src/lib/supabaseApi.ts`.

1. TOC
{:toc}

## Making a call

```
POST https://YOUR-PROJECT-REF.supabase.co/rest/v1/rpc/FUNCTION_NAME
```

| Header | Value |
| --- | --- |
| `apikey` | The publishable key |
| `Authorization` | `Bearer` and the signed-in user's access token |
| `Content-Type` | `application/json` |

The body is a JSON object of the function's parameters. The user is always taken from the token, so no call accepts "who am I" as an input.

```bash
curl -X POST "$SUPABASE_URL/rest/v1/rpc/log_set" \
  -H "apikey: $PUBLISHABLE_KEY" \
  -H "Authorization: Bearer $USER_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "p_id": "7d0f3a52-6f0e-4c0e-9a4e-3f6f5a1f2b11",
    "p_exercise": "pushups",
    "p_value": 12,
    "p_local_date": "2026-12-26"
  }'
```

```json
{ "ok": true, "duplicate": false }
```

### Errors

When a rule refuses a call, the response is HTTP 400 and `message` is written for the user:

```json
{ "code": "P0001", "message": "That day is closed. Only today, and yesterday until noon, can be changed.", "details": null, "hint": null }
```

`redeem_invite` and `nudge` answer HTTP 200 with `{ "ok": false, "error": "..." }` for expected refusals.

## Status and account

| Function | Parameters | Returns |
| --- | --- | --- |
| `get_status` | none | [Status](#the-status-object). Settles any finished days first |
| `complete_signup` | `p_name`, `p_avatar`, `p_tz` | Status. Creates the profile and gives the first gem. Safe to repeat |
| `save_profile` | `p_name`, `p_avatar`, `p_tz`, `p_share_totals`, `p_auto_protect` | Status. Leave out what should not change. A new time zone starts the next local day |
| `export_my_data` | none | Profile, sets, days, gems and body details as JSON |
| `delete_my_account` | none | `{ "ok": true }`. Deletes the user and everything they own |

## Logging

| Function | Parameters | Returns |
| --- | --- | --- |
| `log_set` | `p_id`, `p_exercise`, `p_value`, `p_local_date` | `{ ok, duplicate }` |
| `update_set` | `p_id`, `p_value` | `{ ok }` |
| `delete_set` | `p_id` | `{ ok }` |

`p_id` is a UUID made by the client. Only today, and yesterday until noon, can be changed.

| `p_exercise` | Unit of `p_value` | Points | Most per day |
| --- | --- | --- | --- |
| `walk` | km, to 3 decimals | 10 per km | 60 km |
| `pushups` | reps | 0.5 each | 1,000 |
| `plank` | seconds | 5 per minute | 3,600 seconds |
| `squats` | reps | 0.4 each | 1,000 |

A day has at most 200 sets, and its points stop at 100.

## Gems and rest days

| Function | Parameters | Returns |
| --- | --- | --- |
| `plan_pause` | `p_date` | Status. Today or the next 7 days, if a gem is free and nothing is logged |
| `cancel_pause` | `p_date` | Status. The gem comes back |

## Progress

| Function | Parameters | Returns |
| --- | --- | --- |
| `get_progress` | `p_weeks` (1 to 52, default 12) | Weekly totals, best day per exercise, longest streak, days logged |

The calendar also reads its own sets straight from the table. This is the only direct table read in the app, and row level security limits it to the user's own rows:

```
GET /rest/v1/workout_sets?select=id,exercise:exercise_id,value,local_date,set_no,logged_at
    &local_date=gte.2026-12-01&local_date=lte.2026-12-31&order=logged_at
```

## Friends

| Function | Parameters | Returns |
| --- | --- | --- |
| `friends_overview` | `p_week_start` (a Monday, or null for this week) | `{ week_start, final, people }`, sorted by points |
| `create_invite` | none | `{ code, expires_at, uses }` |
| `redeem_invite` | `p_code` | `{ ok, friend }` or `{ ok: false, error }` |
| `remove_friend` | `p_friend` | `{ ok }` |
| `block_friend` | `p_friend` | `{ ok }`. A blocked person cannot reconnect with a code |
| `nudge` | `p_friend` | `{ ok }` or `{ ok: false, error }` |

Limits: five wrong codes an hour, 20 open invites, and one nudge per friend per day. If a friend hides their totals, `totals` and `top` are null in every day.

## Reminders

| Function | Parameters | Returns |
| --- | --- | --- |
| `save_schedule` | `p_times`, such as `{ "1": "07:30", "6": null }` (1 is Monday) | Status. Null clears a day |
| `save_prefs` | `p_tone`, `p_quiet_start`, `p_quiet_end`, `p_types_on` | Status |
| `save_push_subscription` | `p_endpoint`, `p_p256dh`, `p_auth`, `p_ua` | `{ ok }` |
| `remove_push_subscription` | `p_endpoint` | `{ ok }` |

`p_tone` is `friendly`, `cheeky` or `coach`. `p_types_on` is any of `workout`, `risk`, `gem`, `nudge`, `weekly`.

## Units, height and weight

| Function | Parameters | Returns |
| --- | --- | --- |
| `get_body` | none | `{ settings, weights }` |
| `save_body` | `p_patch`, only the fields to change | The same. Null clears a field |
| `save_weight` | `p_date`, `p_kg` (20 to 400) | The same. One weight per day, and saving again replaces it |
| `delete_weight` | `p_date` | The same |

Values are always stored in km, kg and cm. Units change only how they are typed and shown. Calories are worked out on the phone in `src/lib/calories.ts` and never sent.

## The Status object

Most calls that change something return the full state, so the app needs one shape:

```json
{
  "server_time": "2026-12-26T18:04:11Z",
  "today": "2026-12-26",
  "yesterday_open": false,
  "profile": {
    "user_id": "...", "display_name": "Asha", "avatar_url": null,
    "timezone": "Europe/London", "pending_tz": null,
    "share_totals": true, "auto_protect": true, "joined_on": "2026-12-14"
  },
  "streak": {
    "current": 12, "longest": 12, "logged_today": true,
    "paused_today": false, "at_risk": false, "yesterday_rescue": false
  },
  "gems": { "balance": 2, "cap": 4 },
  "sets": [{ "id": "...", "exercise": "walk", "value": 2.5, "local_date": "2026-12-26", "set_no": 1, "logged_at": "..." }],
  "days": [{ "date": "2026-12-25", "status": "logged", "gem_kind": null, "streak_after": 11, "points": 31, "top": "walk" }],
  "pauses": [],
  "exercises": [{ "id": "walk", "name": "Walking", "unit": "km", "points": 10, "per_units": 1, "max_per_day": 60 }],
  "schedule": [{ "weekday": 1, "time": "07:30" }],
  "prefs": { "tone": "friendly", "quiet_start": "22:00", "quiet_end": "07:00", "types_on": ["workout", "risk", "gem", "nudge", "weekly"] },
  "push_devices": 1,
  "friend_count": 3
}
```

`sets` covers today and yesterday. `days` covers the last 120 days. Before sign-up is finished, `profile` is null and only `server_time` comes with it.

## Not called by the app

| Call | Who calls it | Access |
| --- | --- | --- |
| `keepalive` | A daily GitHub workflow, so the free project is not paused | Publishable key |
| `plan_notifications` | `send-push` | Service role only |
| `mark_notification` | `send-push` | Service role only |
| `POST /functions/v1/send-push` | pg_cron, every 5 minutes | `x-cron-secret` header, otherwise 401 |

`send-push` answers with counts:

```json
{ "due": 4, "sent": 3, "failed": 0, "removed": 1 }
```

Next: [Database schema](database.md)

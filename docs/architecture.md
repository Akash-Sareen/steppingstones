---
title: Architecture
nav_order: 2
---

# Architecture
{: .no_toc }

The browser app talks straight to Supabase. There is no server of our own in between. All the rules live in Postgres functions, so a modified app cannot hand itself a streak or a gem.

1. TOC
{:toc}

## The whole system

```mermaid
flowchart TB
  cf["Cloudflare Workers<br/>serves the app files"]
  subgraph phone["Phone or browser"]
    direction LR
    idb[("IndexedDB<br/>unsent sets")] <--> ui["React app<br/>and 3D cairn"]
    sw["Service worker<br/>offline and push"]
  end
  subgraph supa["Supabase"]
    auth["Auth"]
    rest["REST API"]
    edge["Edge Function<br/>send-push"]
    cron["pg_cron<br/>scheduled jobs"]
    pg[("Postgres<br/>data and rules")]
  end
  google["Google sign-in"]
  psvc["Push services<br/>Google, Apple, Mozilla"]

  cf --> phone
  phone -->|"sign in"| auth
  phone -->|"function calls"| rest
  auth <--> google
  rest --> pg
  cron -->|"every 5 min"| edge
  cron -->|"settle days, gems"| pg
  edge -->|"what is due?"| pg
  edge --> psvc
  psvc -->|"notification"| phone
```

| Part | Job | Code |
| --- | --- | --- |
| React app | Screens, state, offline queue | `src/` |
| 3D cairn | Draws the stones. Loaded after the first screen so logging never waits for it | `src/components/cairn3d.ts` |
| Service worker | Keeps the app working offline and shows notifications | `public/sw.js` |
| Cloudflare Workers | Serves the built files and security headers | `wrangler.toml`, `public/_headers` |
| Supabase Auth | Google sign-in and user tokens | Supabase dashboard |
| Postgres | Data, access rules, streaks, gems, points | `supabase/migrations/` |
| `send-push` | Sends the reminders that are due | `supabase/functions/send-push/` |
| pg_cron | Runs the scheduled jobs | `supabase/schedule.sql` |
| GitHub Actions | Tests, deploys, backs up | `.github/workflows/` |

## Signing in

```mermaid
sequenceDiagram
  actor U as User
  participant A as App
  participant S as Supabase Auth
  participant G as Google
  participant D as Postgres
  U->>A: Continue with Google
  A->>S: Start sign-in (PKCE)
  S->>G: Redirect
  G-->>S: User approves
  S-->>A: Back to the app with a code
  A->>S: Exchange the code for a session
  A->>D: get_status()
  alt First visit
    D-->>A: profile is null
    A->>D: complete_signup(name, photo, time zone)
    D-->>A: Status, with 1 gem
  else Returning
    D-->>A: Status
  end
```

## Logging a set

The set is saved on the phone first and shown at once. It is sent when there is a connection.

```mermaid
sequenceDiagram
  actor U as User
  participant A as App
  participant Q as IndexedDB queue
  participant D as Postgres
  U->>A: Tap +12 push-ups
  A->>A: Make a set ID
  A->>Q: Save the set
  A-->>U: Show it and drop the stone
  A->>D: log_set(id, exercise, value, date)
  alt Saved, or already saved before
    D-->>A: ok
    A->>Q: Remove from the queue
    A->>D: get_status()
  else No connection
    A-->>U: Show "Offline"
    Note over A,Q: Tried again when the app is back online
  else Refused by a rule
    D-->>A: Error message
    A->>Q: Remove from the queue
    A-->>U: Show the reason
  end
```

The phone creates the ID, so sending the same set twice saves it once.

## Sending a reminder

```mermaid
sequenceDiagram
  participant C as pg_cron
  participant E as send-push
  participant D as Postgres
  participant P as Push service
  participant W as Service worker
  C->>E: POST with x-cron-secret
  E->>D: plan_notifications()
  Note over D: Checks time zone, quiet hours,<br/>today's log and the daily limit of 3,<br/>then records each message
  D-->>E: One row per device
  loop Each device
    E->>P: Encrypted push
    P->>W: Deliver
    E->>D: mark_notification()
  end
```

Each message is recorded in `notification_log` before it is sent, so none goes out twice. If the push service says a device is gone (404 or 410), its subscription is deleted.

## Settling a day

A day stays open until noon the next day. After that it is settled once and stored in `day_results`.

```mermaid
flowchart LR
  noon["Noon the next day"] --> q1{"Any set logged?"}
  q1 -->|Yes| logged["Logged<br/>streak + 1"]
  q1 -->|No| q2{"Rest day planned?"}
  q2 -->|Yes| pause["Gem day<br/>streak holds"]
  q2 -->|No| q3{"Auto-protect on<br/>and a gem free?"}
  q3 -->|Yes| auto["Gem spent<br/>streak holds"]
  q3 -->|No| missed["Missed<br/>streak is 0"]
```

If you log on a day you had planned as rest, the gem comes back. This runs every 15 minutes and also each time you open the app.

## From a push to live

```mermaid
flowchart LR
  push["Push to master"] --> test["Type check,<br/>tests, build"]
  test --> mig["Apply database<br/>migrations"]
  mig --> fn["Deploy<br/>send-push"]
  fn --> site["Deploy app<br/>to Cloudflare"]
```

If any step fails, the later steps do not run. Pull requests run the first step only.

## Choices worth knowing

- **Rules in the database.** The app can only read its own rows and call functions. No table accepts direct writes from the app.
- **One clock.** Every rule asks `internal.clock()` for the time. Tests replace that one function to check midnight, noon and clock changes.
- **Security headers.** The content security policy allows scripts from our own address only, and connections only to our address and Supabase.
- **Demo mode.** `src/lib/api.ts` defines one interface with two versions: Supabase, and a local copy for the demo.
- **3D fallback.** If the phone cannot run WebGL, the same pile is drawn flat.

Next: [User flow](user-flow.md)

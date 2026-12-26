---
title: Database schema
nav_order: 5
---

# Database schema
{: .no_toc }

The database is Postgres, hosted by Supabase. It has 16 tables in the `public` schema. Helper functions live in a separate `internal` schema that the app cannot call.

1. TOC
{:toc}

## How the tables relate

Everything hangs off `profiles`. Deleting a user deletes all their rows.

```mermaid
flowchart LR
  au["auth.users<br/>(Supabase)"] ---|"1 to 1"| p["<b>profiles</b>"]
  subgraph activity["Activity"]
    ws["workout_sets"]
    dr["day_results"]
  end
  subgraph gems["Gems"]
    gl["gem_ledger"]
    pp["planned_pauses"]
  end
  subgraph social["Friends"]
    fr["friendships"]
    iv["invites"]
    ia["invite_attempts"]
  end
  subgraph remind["Reminders"]
    sc["schedules"]
    np["notification_prefs"]
    ps["push_subscriptions"]
    nl["notification_log"]
  end
  subgraph body["Body"]
    bs["body_settings"]
    bw["body_weights"]
  end
  p --- activity
  p --- gems
  p --- social
  p --- remind
  p --- body
  ws -.- ex["exercises"]
  nl -.- mt["message_templates"]
```

Every table in a box has a foreign key to `profiles`. Dotted lines are links by ID that have no foreign key. The sections below show the columns.

## People and activity

```mermaid
erDiagram
  profiles ||--o{ workout_sets : logs
  profiles ||--o{ day_results : gets
  exercises ||..o{ workout_sets : defines
  profiles {
    uuid user_id PK "also auth.users.id"
    text display_name "1 to 30 characters"
    text avatar_url
    text timezone
    text pending_tz "starts the next day"
    date pending_after
    boolean share_totals
    boolean auto_protect
    date joined_on
    timestamptz created_at
  }
  workout_sets {
    uuid id PK "made on the phone"
    uuid user_id FK
    text exercise_id
    date local_date
    int set_no
    numeric value "km, reps or seconds"
    timestamptz logged_at
  }
  day_results {
    uuid user_id PK,FK
    date local_date PK
    text status "logged, gem, missed"
    text gem_kind "pause, auto"
    int streak_after
    numeric points
    text top_exercise
  }
  exercises {
    text id PK
    date valid_from PK
    text name
    text unit
    numeric points
    numeric per_units
    numeric max_per_day
  }
```

`exercises` keeps history. To change how points work, add a row with a later `valid_from`, and old days keep their old points.

## Gems and rest days

```mermaid
erDiagram
  profiles ||--o{ gem_ledger : "earns and spends"
  profiles ||--o{ planned_pauses : plans
  gem_ledger {
    bigint id PK
    uuid user_id FK
    int change "-1, 0 or 1"
    text reason "signup, weekly, pause, auto, refund"
    date earned_on
    date week_start
    date covers_date
    timestamptz created_at
  }
  planned_pauses {
    uuid user_id PK,FK
    date local_date PK
  }
```

The gem balance is the sum of `change`. A trigger keeps it between 0 and 4, and a unique index allows one weekly gem per week.

## Friends

```mermaid
erDiagram
  profiles ||--o{ friendships : "is in"
  profiles ||--o{ invites : creates
  profiles ||--o{ invite_attempts : makes
  friendships {
    uuid user_a PK,FK "always the smaller id"
    uuid user_b PK,FK
    text status "active, blocked"
    uuid blocked_by
    timestamptz created_at
  }
  invites {
    bigint id PK
    text code_hash UK "the code is not stored"
    uuid inviter_id FK
    timestamptz expires_at
    int uses_left
  }
  invite_attempts {
    bigint id PK
    uuid user_id FK
    timestamptz at
    boolean ok
  }
```

## Reminders

```mermaid
erDiagram
  profiles ||--o{ schedules : sets
  profiles ||--|| notification_prefs : has
  profiles ||--o{ push_subscriptions : registers
  profiles ||--o{ notification_log : receives
  message_templates ||..o{ notification_log : words
  schedules {
    uuid user_id PK,FK
    smallint weekday PK "1 is Monday"
    time workout_time
  }
  notification_prefs {
    uuid user_id PK,FK
    text tone "friendly, cheeky, coach"
    time quiet_start
    time quiet_end
    text_array types_on
  }
  push_subscriptions {
    uuid id PK
    uuid user_id FK
    text endpoint UK
    text p256dh
    text auth
    text user_agent
    timestamptz created_at
    timestamptz last_ok_at
  }
  notification_log {
    bigint id PK
    uuid user_id FK
    uuid from_user FK "for nudges"
    text type "workout, risk, gem, nudge"
    int template_id
    date local_date
    text status "pending, sent, failed"
    text title
    text body
    timestamptz sent_at
  }
  message_templates {
    int id PK
    text type
    text tone
    text title
    text text
    int min_streak "shortest streak it suits"
  }
```

## Units, height and weight

```mermaid
erDiagram
  profiles ||--o| body_settings : has
  profiles ||--o{ body_weights : records
  body_settings {
    uuid user_id PK,FK
    text walk_unit "km, mi, steps"
    text weight_unit "kg, lb, st"
    text height_unit "cm, ft"
    int height_cm
    int steps_per_km
    boolean calories_on "off by default"
    int birth_year
    text sex "for the calorie formula"
    text activity "sitting, feet, hard"
  }
  body_weights {
    uuid user_id PK,FK
    date local_date PK
    numeric kg
  }
```

## Who can read what

Row level security is on for every table.

| Access | Tables |
| --- | --- |
| A signed-in user reads their own rows | `profiles`, `workout_sets`, `day_results`, `gem_ledger`, `planned_pauses`, `schedules`, `notification_prefs`, `push_subscriptions`, `body_settings`, `body_weights` |
| Any signed-in user reads all rows | `exercises`, `message_templates` |
| No direct access | `friendships`, `invites`, `invite_attempts`, `notification_log` |
| Direct writes from the app | None. Writes go through the [API functions](api.md) |

Friends' data comes only from `friends_overview()`, which returns the shared fields and nothing else. The project owner can still see every row in the Supabase dashboard.

Next: [Database migrations](migrations.md)

---
title: Overview
nav_order: 1
---

# SteppingStones

SteppingStones is a fitness streak app that installs from the browser. You log walking, push-ups, plank and squats. Every day you log adds a stone to a 3D cairn. Friends have cairns too, and you compete on a weekly board. Gems protect your streak on days off, and reminders arrive as push notifications.

[Open the app](https://app.steppingstones.workers.dev){: .btn .btn-primary }
[Source on GitHub](https://github.com/Akash-Sareen/steppingstones){: .btn }

## Read in this order

| Page | What it answers |
| --- | --- |
| 1. [Architecture](architecture.md) | What the parts are and how a request travels through them |
| 2. [User flow](user-flow.md) | What a person sees, from first open to a daily habit |
| 3. [API](api.md) | Every call the app makes, with inputs, outputs and errors |
| 4. [Database schema](database.md) | The tables, how they relate and who can read them |
| 5. [Database migrations](migrations.md) | How schema changes are written, tested and applied |
| 6. [Setup](setup.md) | How to run your own copy, and how to add users |
| 7. [Configuration](configuration.md) | Each environment variable and each component |
| 8. [Contributing](contributing.md) | How to propose a change or get in touch |

## Try it in two minutes

You need Node 22. No accounts are needed.

```bash
git clone https://github.com/Akash-Sareen/steppingstones.git
cd steppingstones
npm install
npm run dev
```

Without any settings the app starts in **demo mode**. It has sample history and sample friends, and everything stays in your browser.

## The rules in short

- A day counts when you log at least one set of any exercise.
- A day runs midnight to midnight in your own time zone. You can still log yesterday until noon today.
- You get one gem at sign-up and one every Monday, up to four. A gem covers a missed or planned rest day, so the streak holds but does not grow.
- Points are 10 per km walked, 0.5 per push-up, 5 per minute of plank and 0.4 per squat, up to 100 a day.

Next: [Architecture](architecture.md)

---
title: User flow
nav_order: 3
---

# User flow
{: .no_toc }

1. TOC
{:toc}

## First time

```mermaid
flowchart TD
  open["Open the app link<br/>or a friend's invite link"] --> ios{"iPhone, in the browser?"}
  ios -->|Yes| install["Add to Home Screen steps<br/>(can be skipped)"]
  ios -->|No| login
  install --> login["Continue with Google"]
  login --> has{"Has a profile?"}
  has -->|Yes| today["Today"]
  has -->|No| setup["Name, photo,<br/>workout time, friend code"]
  setup --> push["Turn on reminders,<br/>or Not now"]
  push --> today
```

Only the name is required. Without a workout time, reminders come at 18:00. An invite link fills in the friend code.

On iPhone, reminders need iOS 16.4 or later and work only from the Home Screen app. That is why the install steps come before sign-in.

## Every day

```mermaid
flowchart TD
  remind["Reminder at workout time"] --> today["Today: streak, cairn,<br/>four exercises"]
  self["Opens the app"] --> today
  today --> quick["Tap the + button<br/>adds your last amount"]
  today --> sheet["Tap the exercise name<br/>choose amount and day"]
  today --> repeat["Repeat yesterday"]
  quick --> saved["Set saved"]
  sheet --> saved
  repeat --> saved
  saved --> first{"First set today?"}
  first -->|Yes| stone["A new stone drops<br/>streak + 1"]
  first -->|No| grow["Today's stone grows"]
  stone --> undo["Undo is offered<br/>for 5 seconds"]
  grow --> undo
```

If nothing is logged by 20:30 and the streak is at risk, one evening warning goes out.

## Resting without losing the streak

```mermaid
flowchart LR
  menu["Menu, Rest days"] --> pick["Pick today or one of<br/>the next 7 days"]
  pick --> gem{"Gem free?"}
  gem -->|Yes| set["Gem set aside,<br/>streak will hold"]
  gem -->|No| no["Not possible"]
  set --> cancel["Cancel, or log anyway:<br/>gem comes back"]
```

With auto-protect on, a forgotten day uses a gem by itself.

## Friends

```mermaid
flowchart TD
  add["Friends, add a friend"] --> make["Share a link<br/>with a 6 character code"]
  add --> enter["Enter a friend's code"]
  make --> join["Friend opens the link<br/>and signs in"]
  join --> board["Both appear on<br/>each other's board"]
  enter --> board
  board --> compare["Compare points, streak<br/>or one exercise by week"]
  board --> nudge["Nudge a friend who<br/>has not logged today"]
  board --> person["Open a friend:<br/>remove or block"]
```

A code lasts 7 days and works for up to 10 people.

Friends see your name, photo, streak, weekly points and daily totals. You can hide the totals. They never see your email, workout time, gems, height, weight or calories.

## Where things are

| Screen | What is there |
| --- | --- |
| Today | Streak, cairn, quick logging, calories if switched on |
| Friends | Weekly board, everyone's cairns, invites, nudges |
| Progress | Calendar, 12 weeks of totals, personal bests |
| Menu | Theme, units, height and weight, rest days, reminders, profile, data and account |

"Data and account" has the download of your data and account deletion.

Next: [API](api.md)

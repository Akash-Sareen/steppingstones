---
title: Contributing
nav_order: 9
---

# Contributing
{: .no_toc }

Bug reports, ideas and pull requests are welcome.

## Get in touch

The best way to reach me is through my portfolio site.

[akash-sareen.vercel.app](https://akash-sareen.vercel.app/){: .btn .btn-primary }

For a bug or a feature idea, you can also [open an issue](https://github.com/Akash-Sareen/steppingstones/issues). Please report security problems through the portfolio site, not in a public issue.

## Reporting a bug

Include:

- What you did, what you expected and what happened
- Your phone, browser and its version
- Whether you opened the app from the Home Screen or in the browser
- A screenshot, with personal details covered

## Making a change

For anything larger than a small fix, please get in touch first, so you don't spend time on something that will not fit.

1. Fork the repository and make a branch.
2. Run `npm install` and `npm run dev`. Demo mode needs no accounts.
3. Make the change.
4. Run the checks:

   ```bash
   npm run typecheck
   npm test
   npm run build
   ```

5. Open a pull request that says what changed and why. Add a screenshot for anything visual.

Pull requests run the tests. Only a push to `master` deploys.

## Where to look

| To change | Start in |
| --- | --- |
| A screen | `src/screens/` |
| Colours and spacing | `src/styles.css`, `src/lib/theme.ts` |
| The stones | `src/components/cairn3d.ts`, `src/lib/look.ts` |
| Units or calories | `src/lib/units.ts`, `src/lib/calories.ts` |
| Streak, gem or point rules | A new file in `supabase/migrations/`, and the demo copy in `src/lib/engine.ts` |
| Reminder wording | A new migration that changes `message_templates` |
| These docs | `docs/` |

## House rules

- Streak, gem and point rules belong in the database. The TypeScript copy is only for the demo, so change both.
- Never edit a migration that has been applied. See [Database migrations](migrations.md).
- A new rule needs a test in `tests/db/`.
- Never commit keys, tokens or `.env` files.
- Reminder messages never mention weight, body shape or guilt.
- Use plain words in the app, and check a change on a small phone screen.

Back to the [Overview](index.md)

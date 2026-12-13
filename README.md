# Traffic Light Mood

*Formerly called Mood Tap. The web address still uses the old name for now.*

A one-tap mood log. Twice a day you tap **Up**, **Fine** or **Down**. After a week, Trends turns those taps into a few plain sentences: how long your swings take, how long the ups and downs last, which weekdays run high or low, and a colour block for every week.

- **Landing page:** https://mood-tap.pages.dev
- **Live app:** https://mood-tap.pages.dev/app/
- **Try it with a year of sample data:** https://mood-tap.pages.dev/app/?demo (nothing is saved)
- **Install on Android:** open the live app in Chrome, then menu → *Install app*. It opens full screen, works offline and keeps its data on the phone.

## Who made it and how

Product and design by Chris Woolfrey. The design went through three versions in Claude Design and ended in a high-fidelity handoff (colours, type, spacing, copy and the Trends maths). The code was written by Claude, Anthropic's AI agent, working from that handoff under Chris's direction; Chris set the scope, made the product decisions below and reviewed the result.

## Run it locally

You need Node 20 or later. There is no build step and nothing to install.

```sh
npm test     # unit tests
npm start    # serves the app at http://localhost:4173
```

Open http://localhost:4173/app/?demo to see the app with a year of sample data.

## How it's built

| Part | File | What it does |
|---|---|---|
| Landing page | `index.html`, `assets/` | What the app is, how to install it, and what happens to your data |
| Screens | `app/index.html`, `app/src/app.js` | Today (check-in) and Trends tabs, the range picker and the week detail sheet |
| Trends maths | `app/src/trends.js` | Pure functions: day score, day class, swing length, run lengths, average week, better part of day, weeks |
| Storage | `app/src/store.js` | IndexedDB on the device; an in-memory store for `?demo`; import validation |
| Offline + install | `app/sw.js`, `app/manifest.webmanifest`, `app/icons/` | Caches the app so it opens without a connection; makes it installable |
| Retired worker | `sw.js` | Clears the old root-level cache for browsers that installed the app before it moved to `/app/` |
| Tests | `tests/trends.test.js` | 14 tests covering the handoff's rules, edge cases and import |
| CI | `.github/workflows/ci.yml` | Runs the tests on every pull request and push to `main` |
| Agent notes | `CLAUDE.md` | Rules for Claude Code when working in this repo |

### The Trends rules (from the handoff)

- **Check-ins:** Morning before 3 pm, Evening after. One answer per window, changeable while the window is open. A window that passes is Missed; there's no back-filling.
- **Day score:** mean of the day's check-ins (Up 2, Fine 1, Down 0). **Day class:** ≥ 1.34 up, ≤ 0.66 down, otherwise fine.
- **Swing length:** autocorrelation of mean-centred daily scores for lags of 5–21 days; shown if the best correlation is above 0.15.
- **Run lengths:** consecutive days of the same class; a missing day breaks a run.
- **Average week:** each weekday's mean minus the overall mean.
- **Better part of day:** shown when mornings and evenings differ by more than 0.08.
- **Weeks:** Monday-start, coloured by the class of the week's mean, grouped by the month they start in.

### Decisions not in the handoff

- **Trends waits for 7 logged days**, with a progress meter until then. The handoff designed no empty state.
- **Swing length needs 28 logged days** before it says anything, so it doesn't report noise as a rhythm.
- **Ranges start at your first check-in**, so a new user doesn't see months of blank weeks.
- **Export and import (JSON, plus CSV export).** Data lives only on the phone, so losing the phone would lose the history.
- **A run sentence is hidden if that class never happened** in the range, rather than claiming "about 1 day".

## Next steps: a backend

Version 1 deliberately has no server. These need one:

- **Sync between devices.** Add accounts and store check-ins in a hosted database. Supabase (Postgres with row-level security so each user sees only their rows) or Cloudflare D1 behind a Pages Function would both fit. The record shape already has `date`, `slot`, `mood` and a timestamp, so the local store would become a cache that syncs.
- **Reminders at 9 am and 6 pm.** Web push on Android needs a push service and a scheduled job to send the notifications.
- **Privacy.** Mood data is sensitive. Any sync needs encryption at rest, a clear delete-my-data option and an export that still works.

## Notes on working with an AI agent

Things that went wrong during the build and how they were caught:

- **Sample data with no down weeks.** A 10-day mood cycle averages out across a 7-day week, so every week block came out Fine or Up. Caught by looking at the rendered screen, not by the code; fixed by adding a slower seasonal wave to the sample data.
- **A test command that didn't run.** `node --test tests/` failed on Node 22. Caught by running the tests; fixed by naming the files explicitly.
- **A layout bug on phones.** In the browser demo, the demo controls wrapped onto two lines and pushed the app off screen. Caught from a phone-width screenshot.
- **Unreadable highlights in dark mode.** Light text sat on light highlighter stripes. Caught from a dark-mode screenshot.

The pattern: the agent's code ran, but the problems showed up in the output. Looking at the result on a real screen size, in both themes, caught more than reading the code did.

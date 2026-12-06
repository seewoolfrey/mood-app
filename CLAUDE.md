# Mood Tap: notes for Claude Code

## What this is
A one-tap mood log. Twice a day the user taps Up, Fine or Down. Trends turns the taps into a few plain sentences. Simplicity is the product: no notes, no tags, no extra charts.

## Rules
- No build step and no runtime dependencies. Plain HTML, CSS and ES modules, served as static files.
- All Trends maths lives in `src/trends.js` as pure functions. Change the maths there, and add or update a test in `tests/trends.test.js` in the same change.
- Data stays on the device (IndexedDB via `src/store.js`). Don't add network calls for user data without a decision recorded in the README.
- Design tokens are in `styles.css` and come from the v3 design handoff. Text on mood colours is always ink `#1f1c19`, never white.
- Copy is sentence case and short. Use "day" when N = 1.
- When you add or rename a file the app needs offline, add it to `SHELL` in `sw.js` and bump `CACHE`.

## Commands
- `npm test` runs the unit tests (Node 20+).
- `npm start` serves the app at http://localhost:4173. Add `?demo` to the URL for a year of sample data that is never saved.

## Workflow
- One change per pull request. CI runs the tests on every pull request.
- Before opening a pull request: run `npm test`, then open the app and check the Today and Trends screens on a phone-width window.

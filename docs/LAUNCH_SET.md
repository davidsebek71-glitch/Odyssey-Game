# Launch set build — weeks 1 and 2 of the January 2027 unit

This file is the repository's own record of the launch-set build. The full
planning documents live in the "Odyssey to Olympus" Claude project:

- `LAUNCH_SET_PLAN_2026-12-18.md` — the approach and the work packages (P0 to P12)
- `BUILD_CHANGE_LIST_2026-12-18.md` — what changes and why (item codes C1, A1 …)
- `MYTH_REMIX_UNIT_PLAN.md` (Draft 4) — the unit this build serves

## Rules for this build

1. The launch set is built in the islands layer (`routes/`, `lib/`, `content/`,
   the island pages) as small modules, each with a test file.
2. The old game (`server.js`, `student.html`, `teacher.html`) is parked, not
   edited and not deleted. Old endpoints are reused only where small and proven.
3. `main` deploys to Railway automatically. Nothing is pushed to `main`.
   Every package is a pull request into the `launch-set` branch.
4. Standing code rules: `query()` for SELECT, `run()` for writes (it saves),
   `req.user.type === 'teacher'`, `TEST_PERIOD = 'Test'`, ghost players excluded,
   new tables and columns added explicitly, real code read before SQL is written.
5. Every package: tests added to `tests/`, the full suite passing,
   `node --check` clean, then a hand run in Test Period with two student accounts.

## Starting point

- Branch `backup/pre-launch-set-2026-12-18` marks `main` before any launch-set
  work (commit `8f97e87`, November 29, 2026).
- Baseline on December 18, 2026, before any change: API tests 8 of 8 files
  passed; browser tests 11 of 11 files passed.

## Running the browser tests where Playwright cannot download its browser

`tests/run.sh ui` needs Playwright. In a workspace that blocks the browser
download and Google Fonts, install Playwright outside the repository and
preload a small script that (a) launches the installed Chrome with
`--no-sandbox` and (b) answers `fonts.googleapis.com` and `fonts.gstatic.com`
with an empty stylesheet, so "no page errors" only reports real errors:

```bash
NODE_PATH=/path/to/tools/node_modules NODE_OPTIONS="-r /path/to/pw-preload.js" tests/run.sh all
```

## Packages

| Package | What | Status |
|---|---|---|
| P0 | Safety net: tag, branch, baseline | Done, except the Railway database backup (David) |
| P1 | The island is home | Pull request open |
| P2 | Crews | Pull request open |
| P3 | Founding trouble | Pull request open |
| P4 | Points belong to the student | Pull request open |
| Save pacing | Database saves at most once every 2 seconds; final save on shutdown | Pull request open |
| P5–P12 | See the plan | Not started |

## Known gaps to pick up later

- Map photos are stored inside the database, so every save rewrites them all
  (about 20 MB with 52 maps). Moving them to files, as pin photos already are,
  would make a save about a millisecond. It touches about twenty places in
  `server.js`.
- A save writes straight over the database file. Writing to a temporary file
  and renaming it would protect the file if the server died mid-write.

- `POST /api/teacher/island/pins/:id/review` will approve a pin that was never
  submitted (a draft). The approval screen only lists submitted pins, so it does
  not happen in normal use. Found while writing the P4 tests; left as it was.
- Built-in monster battles (`routes/monsters.js`) still read and change the old
  alliance pool. They are parked and get switched off with the other section 5
  items.
- A student in no crew does not appear on the world map.
- The full planning documents are in the Claude project, not yet copied here.

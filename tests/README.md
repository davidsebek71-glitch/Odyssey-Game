# Tests

Scripts that check the islands build (Stages 1–8), the launch-set packages (P1 onward) and Revenge of the Gods end to end.
They never touch the real database: `run.sh` copies the app into a temporary
folder, starts it on a fresh database with test accounts, runs the tests, and
deletes the folder.

## Running

From the repository root:

```bash
tests/run.sh
```

The other modes:

- `tests/run.sh` runs the **API tests**, about 2 minutes.
- `tests/run.sh ui` runs the **browser tests**. They need Playwright with Chromium (`npm install --no-save playwright` and `npx playwright install chromium`).
- `tests/run.sh all` runs both.
- `tests/run.sh tests/api/stage7_api.js` runs just the files you name.

Each file prints ✓ or ✗ for every check. The run ends with `All N test files
passed.` or names the files that failed. Set `KEEP=1` to keep the temporary
folder afterwards, with the server log, screenshots and the output of each failed file.

**Two versions of the island page:** the older files run with `ISLAND_CLASSIC=1` (every feature shown). Files named `clean_*` run against the page students get (`content/island_page.json`); `run.sh` restarts the server between them.

**Ports:** the app uses `TEST_PORT` (default 4200) and the Claude API stand-in uses `MOCK_PORT` (default 4300).

## What the tests use

| | |
|---|---|
| Teacher | `teacher@test.local` |
| Test Period students | `stuA@test.local` … `stuI@test.local` |
| Other period | `stuX@test.local` (period 1st, no alliance) |
| Password (all) | `pw-test-1` |
| Alliances | Test Argonauts (A, B; owns Armory + Dock), Test Spartans (C, D), Test Minoans (E, F, I; owns Transport Ship), Test Myrmidons (G, H) |

These accounts exist only in the temporary database. Most tests start by
calling the Test Period reset, so they can run in any order and more than once.

## Files

| File | Checks |
|---|---|
| `api/island_api.js`, `ui/island_ui.js` | Stage 1: quests unlock with the myth quiz, story pins, submit checks, teacher approval, photos |
| `api/voyage_api.js`, `ui/voyage_ui.js` | Stage 2: build/voyage phases, voyage tokens, visits, responses approved by the teacher |
| `api/stage3_api.js`, `ui/stage3_ui.js` | Stage 3: Oracle Trials, Labyrinth Logic, accommodations, reading dashboard |
| `api/stage4a_api.js`, `ui/stage4a_ui.js` | Stage 4A: god powers, monsters waking and blocking, battles (dice are rigged through `lib/rng-preload.js`) |
| `api/stage4b_api.js`, `ui/stage4b_ui.js` | Stage 4B: student-made Guardian, Lair and Monster encounters |
| `ui/stage5_ui.js` | Stage 5: terrain from the map's color key |
| `ui/stage6_ui.js` | Stage 6: walking the island |
| `api/stage7_api.js`, `ui/stage7_ui.js` | Stage 7: mini game builder, checks, approval, teammate play-test |
| `api/stage8_api.js`, `ui/stage8_ui.js` | Stage 8: AI helper, against `lib/mock-claude.js`, a stand-in for the Claude API that records each request (no real API calls, no key needed) |
| `api/p1_home_api.js`, `ui/p1_home_ui.js` | Launch set P1: login lands on the island (per period), map upload from the island, the "next" line, the teacher's home-screen switch |
| `api/p2_crews_api.js`, `ui/p2_crews_ui.js` | Launch set P2: crews. Start, invite, accept, decline, leave; the limit of four; the teacher's Crews tab (move, new crew, lock) |
| `api/p3_trouble_api.js`, `ui/p3_trouble_ui.js` | Launch set P3: the founding trouble. Write, submit, return with a note, approve, revise; only approved wording is shown to others |
| `api/p4_points_api.js`, `ui/p4_points_ui.js` | Launch set P4: points belong to the student. The points helper on an empty database (award, spend, take back, never negative, ledger equals balance), crewmates earning separately, the teacher's points views |
| `api/p5_quizzes_api.js`, `ui/p5_quizzes_ui.js` | Launch set P5: reading quizzes. Opening a quiz, passing at 80% on one attempt, the grade as the average, the cool-down and the lock, the teacher's clear, reading clusters unlocking a quest, and Hades as optional extra reading |
| `api/p6_gods_api.js`, `ui/p6_gods_ui.js` | Launch set P6: gods on display. The rule as pure functions (two of a god's ways; Hades and Ares; the loosening setting), frames marked by the teacher, gods ticked on an approved piece, side quests, the row on the island and on the world map, and that gods are personal |
| `api/dash_api.js`, `ui/dash_ui.js` | Teacher dashboard home: what is waiting on the teacher (read, return, approve, unlock on the dashboard itself), the class tracker and its town steps, the Toolbox's points adjuster with undo, the Journey logs button, and the page updating by itself |
| `api/p7_settlement_api.js`, `ui/p7_settlement_ui.js` | Launch set P7: the settlement and the town. The rules as pure functions, founding (steps, price, name, reason, place), the name shown at once and removed by the teacher with a note, moving and renaming, the automatic town, a town by hand, the grade as points earned, the world map and the dashboard |
| `api/save_pacing_api.js` | Database saves: at most one every two seconds under load, quick when quiet, nothing lost, and a final save when the server is stopped (starts and stops a second copy of the server) |
| `api/rotg_paths_api.js` | Revenge of the Gods: two alliances choosing the same path |
| `ui/rotg_ui.js`, `ui/rotg_notimer_ui.js` | Revenge of the Gods: two students play through the page; trivia has no timer |

`lib/` holds the shared settings (`env.js`), the account and building setup,
the rigged-dice preload and the Claude API stand-in. Every file in it is test-only.

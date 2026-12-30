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
| P5 | Quizzes for every reading | Pull request open |
| P6 | Gods on display | Pull request open |
| P6b | The quiz plus one other; short readings for six god quests; the Ares quiz | Pull request open |
| Teacher dashboard home | Waiting on you, the class tracker, the Toolbox; unused cards behind one button | Pull request open |
| P7 | The settlement and the town | Pull request open |
| P8 | Real quests and rubric scoring: the Inkblot Poem (site 1), the origin myth (site 2), the crew shield, scores on approval, 30 points for the map and founding trouble | Pull request open |
| P9 | Every site has a challenge and leaves a relic: a name and one line on every quest piece, approved with it; a reader who answers the piece's question receives it (a crewmate on the piece, a visitor in a voyage visit); the rule for a wrong answer is set by class period in `content/relics.json` | Pull request open |
| Practice island | One finished island to play (a founding trouble, three challenges, an ending), for the teacher only for now: `content/practice_island.json`, `routes/practice.js`, `public/practice_island.html`, a link in the Toolbox | Pull request open |
| Week 1 step template (trial) | The fill-in form for one step of a student's island: a named place on the map, the myth borrowed from, a story part, a lock whose answer is a word from that story part, a hint a player can buy, and what the player carries forward. Teacher only for now: `content/step_templates.json`, `public/js/step_rules.js`, `public/step_builder.html`, a link in the Toolbox | Pull request open |
| P10–P12 | See the plan | Not started |

## P5: how the quizzes work

- Questions are in `content/quizzes.json` (12 quizzes offered, 70 questions, copied from David's Google Forms). The rules are pure functions in `lib/quiz_rules.js`; `routes/quizzes.js` stores attempts and applies them; the student page is `public/quiz.html`; the teacher's controls are the Quizzes tab of Island Approvals.
- A quiz is closed for a period until the teacher opens it (one quiz, or a whole week at once).
- Every quiz is worth 10 points. One attempt at 80% or better passes. The grade is the average of every attempt. Points are paid once, at the pass, through `routes/points.js`, rounded to the nearest point with halves up. A passed quiz cannot be retaken.
- A first failed attempt in a school day starts a cool-down (15 minutes; the teacher can change it per period, 0 to 240). A second locks the quiz until the next day. The day is counted in `SCHOOL_TZ` (default `America/Chicago`), not the server's clock. The teacher's clear button removes either and starts the count again.
- A retake asks the same questions in a new order, with the choices in a new order. To vary the questions, add more to a quiz and set `"draw": N`.
- The answer key never leaves the server. After an attempt a student sees the score and which questions were missed.
- Reading clusters (`week1`, `week2`, `week3`) are in the same file. A quest with `"unlock_cluster": "week1"` in `content/island_quests.json` opens when every quiz in that cluster is passed. `sample_week1_site` (Test Period only) is there to check this until P8 adds the real quests.
- Hades is offered as **extra reading** (`"extra": true`, `"week": null`; David, December 19): an optional quiz on the Underworld text. It pays its 10 points and counts toward winning Hades. It is in no reading cluster, is listed under "Extra reading", is not opened by "open all of week 3", and is never the student's Next step. The Persephone story is the Demeter reading and quiz.

## P6: how the gods work

- Thirteen gods (Prometheus added). The rule is configuration in `content/gods.json`, read by the pure functions in `lib/god_rules.js`; `routes/gods.js` gathers what each student has done and applies it; the row is drawn by `public/js/gods.js` on `island.html` and `world.html`; the teacher's controls are the Gods tab of Island Approvals.
- A student wins a god by passing its quiz and doing one other of that god's ways (David, December 19, 4:09 pm: "a quiz plus one other item"; before that it was any two). In the file this is `"rule": {"need": 2, "must": ["quiz"]}`; take `must` out to go back to any two. The ways: **quiz** (the god's quiz passed), **frame** (the god's Comprehension Connection frame, which the teacher marks done), **work** (the god's side quest approved, or the god ticked by the teacher on an approved piece). Apollo and Artemis share a quiz and a frame. The Nine Muses quiz counts toward no god.
- Hades: his optional quiz and his side quest (the Underworld map). Ares (December 19): his own optional quiz, on the short reading "Ares: The God of War", and his side quest on the four children. Both are just different `ways` lists in the file. Each Ares quiz question ends with where to look back in the reading (story and paragraph).
- Gods are personal. Nothing is shared with the crew. Who has won a god is never stored: it is worked out each time from `quiz_passes`, `frame_marks`, approved side-quest pieces (`island_quests.god`) and `pin_gods`. So changing the rule in the file, or the setting below, takes effect at once with nothing to repair.
- A piece counts from the first time it is approved (`published_at`), so reopening a piece to revise it later will not dim a god.
- Per-period setting, off by default: "the weekly frame counts toward every god read that week" (`god_settings`). It is the first step back if the quiz plus one other proves too hard.
- Display: the owner's island shows the row with what each god still needs, the quiz marked "(required)"; in the teacher's table a cell reads "quiz?" when a student has two items done but not the quiz; a visitor sees lit or dim only; the world map lists every student of the period by crew, names in ABC order, with no counts and no ranking. Students in no crew are listed too.
- **Teacher dashboard home (December 19).** David wants the most important information on the dashboard itself, with nothing to click first. `public/js/teacher_home.js` (one script tag in `teacher.html`) draws a section above the cards from `GET /api/teacher/dashboard` (`routes/dashboard.js`, read only): a "Waiting on you" list, oldest first (island pieces and founding troubles with Read, Return and Approve; locked quizzes with Unlock), and a class tracker with one row per student (map, founding trouble, required quizzes passed by week, gods, pieces, points, town steps). It checks again about every 30 seconds while on screen, redraws only on a change, and never while the teacher is typing in it. The four hero log cards are moved (not removed) behind one "Journey logs" button. The five old boxes under the cards (Leaderboard, Pending Approvals, Side Quest Approvals, Building Requests, Recent Activity) are moved behind one "Last year's panels" button, and Manage Alliances shows under the Toolbox. These boxes are never taken out of the page, only shown or hidden, because `teacher.html`'s own code keeps writing into them by id; the Side Quest pop-up is moved to the end of the page so it can still open. A Toolbox button holds the points adjuster and shortcuts to Alliance Doctor, Manage Students and the Island Approvals tabs (`island_review.html?tab=quizzes&period=1st` now opens on that tab and period).
- **Points adjuster:** `POST /api/teacher/points/adjust` `{ student_id, amount, reason }` in `routes/points.js`; a whole number up to 500 either way, a reason required, written to the ledger as category `teacher_adjust`; a balance never goes below zero. Points are the grade for now (David, December 19). The old Award Points and Deduct Points cards still change only the old alliance pool.
- **Town steps** come from `content/town.json` (map, founding trouble approved, 9 of the 11 required quizzes, 6 gods; price and sites not set). David agreed these as the criteria for the Classical Age, judged per student. Nothing grants a town yet: that is P7, which should read the same file.
- **The dashboard's cards (December 19, evening).** After his hand check David said the buttons the new section replaces were still there and the page still looked busy. Only four cards stay on the page: Spin Fate Wheel, Gods & Monsters, Oracle & Labyrinth and Island Approvals (`KEEP_CARDS` in `teacher_home.js`; add a piece of a card's `onclick` text to bring one back). The other twelve are moved, not removed, behind "Last year's tools" with the five old boxes. Manage Students and Alliance Doctor are also buttons in the Toolbox.
- The teacher's Quizzes and Gods tabs keep themselves up to date (December 19): while one is on screen `island_review.html` asks again about every 30 seconds (`quietCheck`) and redraws only when the answer changed, keeping the scroll position and any open list of attempts. It asks nothing while the browser tab is hidden, while the teacher is typing in a box or choosing from a list, or while a student's pieces are open on the Gods tab; after a failed request the gap doubles, up to four minutes. The other Island Approvals tabs still load only when opened.
- The island's frequent check (`/api/island/pulse`) carries only the keys of the gods won; the page fetches the full row only when that changes.
- A quest with `"god": "<key>"` in `content/island_quests.json` is that god's side quest. The ten `god_*_bonus` quests are David's Archaic bonus assignments from the old game (his wording, links and points: 15 each, 10 for Prometheus and Aphrodite), for every period. Each opens when its god's quiz is passed (`"unlock_quiz"`); Ares's opens on the Ares quiz (it was the Aphrodite quiz until December 19). Poseidon's old bonus is not there, because it is the week 3 required piece. Apollo's is the inkblot poem: give that quest `"god": "apollo"` when P8 adds it. Artemis has none. The two sample god quests are switched off.
- Quests can list source links (`"links": [{ "label", "url" }]`), shown under the directions. On December 19 the six quests that pointed at the Rick Riordan book and audio (Zeus, Athena, Aphrodite, Hephaestus, Hades, Ares) were reworded to point at David's short readings, which students get as hard copies with Google Doc backups; their book and audio links are gone. Ares keeps his four website links, and Hera, Hermes, Demeter and Prometheus keep theirs.
- The "Next" line treats optional quests as side quests: a locked one is never mentioned, and an open one is offered only when nothing required is left.
- For P11: `routes/gods.js` returns `setFrame(studentId, frameKey, done, teacherId)`. When a frame's score is entered, call it so the teacher does not mark the frame twice.
- Switched off for a period whose home is the island: the student Gods & Monsters page (`monsters.html` sends the student to the island) and, on the teacher's `monsters_admin.html`, the Evidence cards and Monsters tabs (so no "awaken a monster"). The student-made encounters tab stays. Periods still on the old dashboard are unchanged. The server routes behind those screens are still there, parked.

## P7: how the settlement and the town work

- Each island has **one place that grows**: settlement, town, city, capital. The levels, their steps and their prices are configuration in `content/town.json`; the rules are the pure functions in `lib/settlement_rules.js`; `routes/settlement.js` gathers the facts about a student, stores the place (table `island_settlements`, one row per student) and applies the rules; the box on the island is `public/js/settlement.js`.
- Each level has a `how`: `found` (the student places it on the map, names it and pays the price), `automatic` (granted the moment every step is met, at no cost), `buy` (the student presses a button and pays once every step is met), or `off`. City and capital are `off`.
- **The settlement (level 1)** needs the map uploaded, the founding trouble approved and 40 points to spend. The student taps the map (or uses the arrow keys on the marker), gives a name from the myths (2 to 40 letters) and a one-line reason (3 to 30 words), and presses "Found it for 40 points". It is founded at once. The points are spent through `points.spend`, category `settlement`.
- **Names show at once; the teacher can remove one** (David, December 19, 8:37 pm: "I don't need to approve settlement names but I do need the ability to delete names and tell students to try again"). The Toolbox on the teacher dashboard lists every settlement name with its student and reason, newest first. Remove takes a name down with a note: visitors and the world map then show "Settlement" with no name, the student's island shows the note, and the Next line tells the student to choose a new one. The same name cannot be sent again. Nothing is refunded or lost: the settlement and its level stay. `"approval": true` under `name_rule` in `town.json` brings back approval before a name is shown.
- **The town (level 2) is how the Classical Age opens** (David, December 19): judged for each student, never for a crew. Its steps are the settlement founded, the map, the founding trouble approved, 9 of the 11 required reading quizzes and 6 gods. David chose **automatic and free for now**. It is granted when the student's island next checks for news, or when the teacher's dashboard next loads, whichever comes first. To give it a price later, set `"how": "buy"` and a `price` in `town.json`.
- **A town is stored and kept.** Gods are worked out each time and can go dim; a town cannot be lost that way. The teacher can give a town by hand in the Toolbox and take a hand-given one back; a town a student earned is never taken back.
- **Spending does not lower the grade** (David, December 19). The grade is points earned: awards less teacher corrections. The class tracker shows that number, with "(N to spend)" beside it when the two differ. The student's island shows points left to spend.
- The Next line offers the settlement only when it can be founded right now, after an open quiz and before unfinished drafts. A returned name comes near the top.
- Nothing in the game is locked behind the town yet. Later packages can ask `settlement.state(student).level`.
- Display: a box on the island under the founding trouble, a marker on the map, the level (and approved name) beside each student's gods on the world map, and the Town column of the class tracker.
- Cost on the server: the island's check for news reads one more row (the settlement), plus the student's quiz passes while the next level is the town.

## P8: real quests and rubric scoring

- **Site 1 is the Inkblot Poem** (`site1_apollo_poem` in `content/island_quests.json`): required, at least 16 lines, opened by the Nine Muses and the Apollo and Artemis quizzes (David, December 19: not the whole week 2 set), and it counts toward Apollo. Its directions and its rubric come from David's two documents in his Grace school Drive, "Apollo and the Nine Muses" (the poetic elements menu) and "Apollo and the Nine Muses Student Rubric" (David, December 19: combine them). The rubric `poem` has four parts: Brainstorming and Idea 8, Mini-Epic Structure 8, Poetic Elements 22, Language and Imagery 6. The rubric adds to 44 and the poem is worth 40 (David, December 20), so the score is scaled: `scaledPoints` in `routes/island.js`, nearest whole point, halves up (30 of 44 pays 27). Any rubric quest whose `points` differ from its rubric's total is scaled the same way.
- **Site 2 is the pattern origin myth** (`site2_origin_myth`, "A New Origin Myth"): required, at least 350 words (the directions say 350 to 400; the game has no maximum), opened by all three week 3 quizzes (`"unlock_cluster": "week3"`), and it counts toward Poseidon. It is scored on the rubric `site`: four parts of 10 from the unit plan (source myth, form, the question, the founding trouble), 40 in all.
- **The crew shield** (`crew_shield`, optional, 15 points) is a crew task (`"crew_task": true`, column `island_quests.crew_task`). A student needs a crew to start it. One member places it; crewmates are told who has it and cannot start a second. When it is approved every member of that crew is paid 15, each once (ledger category `crew_task:crew_shield`).
- **`unlock_quiz` can be a list.** The quest opens when every quiz in the list is passed. It is kept in the column as `a,b`.
- **Rubric scoring.** `"rubrics"` in the same file holds named lists of parts (`key`, `label`, `max`). A quest with `"rubric"` is scored part by part when the teacher approves it: one whole number per part, from 0 to that part's max, and the sum is what the student is paid through `routes/points.js`. The quest's points are the total of its parts. The parts are copied to `island_quests.rubric`; a piece's scores are kept in `island_pins.rubric_scores`. Approving without all the scores is refused and nothing is written. A piece is scored once, the first time it is approved. Returning a piece needs no scores. All zeros publish the piece and pay nothing.
- **Where the teacher scores:** the dashboard's "Waiting on you" (the button reads "Score and approve" and opens the score boxes) and the review card in Island Approvals. **What the student sees:** the parts under the directions while writing, and the score for each part on the published piece. Crewmates and visitors never see scores.
- **The map and the founding trouble pay 30 points together, once** (`"milestones"` in the same file; `payFounding` in `routes/trouble.js`). It is paid when the teacher approves the founding trouble, or, if the map came later, on the island's next check for news. The ledger row (category `map_and_trouble`) is the record, so it is never paid twice.
- **The sample quests are off.** Quests whose key begins `sample_` stay in the file because the automated tests are written against them, and the server shows them only when started with `SHOW_SAMPLE_QUESTS=1`, which `tests/run.sh` does. Nobody on Railway sees them, Test Period included.
- **A god's required quest is not called a side quest.** The gods row says `Finish "The Inkblot Poem", or write Apollo into a piece your teacher approves.`
- **Naming the setting (David, December 20).** The old "map with myth names" project is not a quest. A myth must happen in a specifically named place on the island: the origin myth's directions ask for it, and part 4 of the `site` rubric reads "It happens in a named place on the island and touches the founding trouble."
- Not built here: points for a marked frame (David: wait for P11). Poseidon's old bonus does not come back (David, December 19).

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
- A student in no crew is not one of the crew islands on the world map. Since P6 they are listed in the gods display there, under "Not in a crew yet".
- The old shared god powers (`alliancePowers` in `routes/monsters.js`) are still read by the parked built-in battles and by the god-power counter on student-made monsters (`routes/encounters.js`). The change list (C6) replaces that counter with relics for the finale in week 7.
- The full planning documents are in the Claude project, not yet copied here.

### The riddle workshop (inside the step template's riddle kind)

Writing a riddle from a blank box is hard, so the riddle kind walks the writer through six stages:
solve three model riddles (one is the Sphinx's) and see how each was made; start with the answer;
collect what is true about it (the game offers words the answer shares with living things, such as a
river's mouth and bed); turn notes into clues by filling the gaps in a clue shape ("I have … but no …");
read the finished riddle with coaching beside it and put it into the story part with one button; and
show it to a friend with the answer hidden, then say how they did to get advice.

- Content (model riddles, clue shapes, shared words, advice): `content/step_templates.json`, `types.riddle.workshop`.
- Rules (`clue`, `riddle`, `wordplay`, `coach`): `public/js/step_rules.js`.
- Only the riddle box and the answer are checked. Notes, clues, coaching and the friend's try are help and never block a step.
- The stages follow ReadWriteThink's "What Am I? Teaching Poetry through Riddles" and Kenn Nesbitt's riddle lesson at poetry4kids.com.

### Island steps: a student's own step, saved in the game (`routes/steps.js`)

The step template stopped being a teacher-only trial for Test Period students.

- **Who:** `"students"` in `content/step_templates.json`: `off`, `test` (Test Period only, the setting now) or `everyone`.
- **Unlock:** `week1.unlock`: the student must have won `need` (2) of the listed gods (Zeus, Hera, Athena, Prometheus). Winning a god is the quiz plus one other item, so this is "finish two myths."
- **Table `island_steps`,** one row per student and week. `data` is the working draft, saved a moment after each change. `live` is the last version whose author opened their own lock; it is what the teacher reads. `status` is `draft`, `submitted`, `approved` or `returned`.
- **Editing never un-approves a step.** Changes go into `data` and replace `live` only when the author opens their own lock again. The status stays as it was.
- **The server checks the author's own try** (`StepRules.solves`) and never takes "tested" from the browser. A step is stored through `StepRules.tidy`, which keeps only the form's own fields.
- **Student screens:** a card on the island (`public/js/steps_card.js`, one container and one script tag in `island.html`); `step_builder.html` on the student's own map, with "Saved," a status line and "Send to my teacher."
- **Teacher:** the dashboard lists a sent step under "Waiting on you" (kind `step`) with Read, Return and Approve. `GET /api/teacher/steps?period=` lists a period's steps.
- **Test Period reset** clears Test Period's steps.
- Tests: `steps_api`, `steps_ui`.

### The mini game as a kind of puzzle, and the crew play-test

- **Kind `game` ("A mini game"), opening week 3** (`opens` in `content/step_templates.json`; "Things in order" moved to week 6). It reuses the mini game engine (`public/js/minigame.js`) and the three ready-made games in `content/game_templates.json`. The game is stored inside the step (`data.game`), not in `pin_games`.
- **Ready-made games only:** names, pictures, words, questions and positions may change. `StepRules.sameShape` refuses anything else. `StepRules.cleanGame` stores a game as plain data.
- **Its rule in the story:** the survival clue is a sentence of the story part, chosen by tapping it.
- **Checks:** the engine must find a way to survive. The author's own try is the list of their moves, which the server replays (`StepRules.gameWon`).
- **Play-test first:** a kind with `"playtest": true` goes to the author's crew before the teacher (status `playtest`). A crewmate plays it at `/step_builder.html?playtest=<id>` and gives one of four fixed answers. "It works" sends it to the teacher; any other returns it with a fixed note. An author with no crewmates skips the play-test. A change after approval needs no second play-test.
- **`test_period_week`: 3** in the content file puts Test Period ahead, so the mini game can be tried now. Real periods are offered the kinds for the step's own week.

### Work credits: scores for paper and Classroom work (`routes/credits.js`)

How hand-done work gets into the game [David, December 22, 2026]: the teacher brings in the scores.

- **Page:** `public/work_credit.html` (Toolbox → "Bring in scores from Classroom or paper"). The teacher chooses a class period and what the work is, chooses a Classroom grades file (Student work → Settings → "Download these grades as CSV") or pastes rows, checks the list, and approves. The sheet is read in the browser; only names, emails and one score per row are sent.
- **Kinds** (`content/work_credit.json`): a Comprehension Connection (15 points, marks the frame so it counts toward its god), a god's side quest (15 or 20, counts toward its god), Membean (the score is the points, 45 at most per entry), Citizenship (25 at most per entry).
- **Scaling:** a score out of N is turned into points out of what the work is worth; halves round up (`lib/credit_rules.js`).
- **Matching:** by email, then by name when exactly one student in the period has it.
- **Table `work_credits`,** one row per student and item. The same sheet twice changes nothing; a corrected score pays or takes back the difference through the points ledger (category `credit:<kind>`).
- **The island card** names each myth's quiz, its Comprehension Connection and its side quest by title.
- A side quest already approved as a piece on the island is counted with no more points.
- Tests: `credits_api`, `credits_ui`.

## The model island (#23)

`content/practice_island.json`, `routes/practice.js`, `public/practice_island.html`. One finished island in the shape every
student builds: five places in order, a first choice that comes back at place 3, a journal of four discoveries, a last
decision and two endings. Open to every logged-in student (`open_to` in the content file). Nothing is stored on the server.
Tests: `practice_api`, `practice_ui`. Note: `stage7_ui` needs `island_ui` to `stage4a_ui` to run before it in the same run.

## The clean island page (#24)

`content/island_page.json` says what a student sees. `lib/island_page.js` reads it once; every route that hides something asks there.

- **On the screen:** the goal with the founding trouble, this week's list, the map. Everything else is under Extras (`public/js/island_clean.js`, `public/css/island_clean.css`). Laid out for 1366 × 620.
- **Hidden, not deleted** (`show`): older pieces, side quests as pieces and the crew shield (`pieces`), `crews`, `settlement`, `relics`, `walk`, `terrain`. Set one to `true` to bring it back. `"layout": "classic"` with every feature on is the page as it was. A piece already started stays reachable under Extras; a new one cannot be started.
- **This week's list:** `lib/week_list.js` (pure). The week shown is the latest one with a quiz the teacher has opened.
- **Next line:** `lib/next_step.js`; with `clean: true` it ends in `cleanStep()`, which never names a crew, the settlement or an older piece.
- **Side quests** are read under Extras and turned in to the teacher, who brings the score in.
- **Rules changed for both pages:** a score of 0 does not finish a myth; gods who share a reading are one myth (`groupMyths`); a student may draft and test a place once enough quizzes are passed, or once a draft exists, whatever happens to a score; sending waits for the myths, except for a place sent before.
- With crews hidden a mini game goes straight to the teacher.
- **Tests:** `clean_island_api`, `clean_island_ui`. `tests/run.sh` starts the server with `ISLAND_CLASSIC=1` for the older files and restarts it without for files named `clean_*`.

## The wait on Next in the model island (#25)

`next_wait_seconds` in `content/practice_island.json` (12): Next stays unlit that long after each piece of the story. No wait, and "Show it all", for the teacher and for a student who has already reached an ending. 0 turns it off. Use the same rule in the player for student islands.

## The pixel look and NEW UNLOCK (#26)

- **Look:** `public/css/pixel.css`, on pages whose body has the class `px` (the clean island page and the model island). Scenes, stepped frames, retro titles. Story text and directions stay in a plain font, black on white. New student pages should use it.
- **Small copies** of last year's art and sounds are in `public/pixel`, about 1 MB in all. `scripts/pixel-assets.js` makes them; the game never runs it. The full-size files are untouched. The font is in `public/fonts` (Open Font License).
- **NEW UNLOCK:** `public/js/god_show.js`, from last year's `playCelebration`. Table `god_shows` remembers which gods a student has seen; `/api/island/me` and `/pulse` return `gods_new`; `POST /api/gods/shown`. Skip, mute, and no flashing or shaking when the device asks for reduced motion.
- **Timing (#28):** each strike has one moment of impact, 125 ms in (`IMPACT` in `god_show.js`, 12% in the `px-` keyframes): bolt, flash, shake and sound together. The sound is loaded before the show starts and played on the Web Audio clock. Each clip in `public/pixel/sound` starts where the sound itself starts (`node scripts/pixel-assets.js sound` re-cuts them).
- **Model island:** one scene for each place (`SCENE` in `practice_island.html`) and a pixel map.

## Whose login is this? (#27)

`public/js/who.js` puts the student's name and period at the top of every student page and first on the browser tab. The name comes from `GET /api/whoami` for the login the page is using. If another tab logs in as someone else, the chip turns yellow and says so. Add the script to every new student page, just before `</body>`; it finds the heading in `.topbar` or `.top`.

## The Place 1 builder with a choice (#29)

`content/places.json`, `public/js/place_rules.js` (pure), `routes/places.js`, `public/place_builder.html`, table `island_places` (one row per student and place).

- **Place 1 is the arrival and the first choice,** not a lock or a riddle: a name and a spot on the map; a story of 75 to 125 words; a question and two actions, each with a reason a player might pick it; a result for each (30 to 60 words) and one line for each saying what is different afterwards (fields `a_remember`, `b_remember`; a change to them needs no second play); a discovery for the journal; what was borrowed from a myth and how it was changed. No hint. Every limit is in the content file.
- **One part at a time,** seven parts, with the checklist beside the part as the way between them. Saved as it is typed; words that did not reach the game are kept in the browser and brought back.
- **Built = the author has played both actions** (`POST /api/places/mine/1/play`, kept on the server in `played`). It does not wait for the teacher. The island counts it and ticks it at once. A change a player would read (`playKey`) asks for both plays again; any other change goes straight in.
- **Three versions in a row:** `data` (the draft), `live` (built), `approved` (what classmates will be given). A change to an approved place waits in `live` until the author sends it and the teacher approves it.
- **The teacher approves the wording they read:** the review carries `version`; if the place changed, it is refused and shown again. On the dashboard the first press of Approve opens the place.
- **On the clean island page** the Place 1 row, the map marker and the Next line follow `routes/places.js`. The classic page (older tests) still follows `routes/steps.js`. The lock-and-riddle builder (`step_builder.html`, `island_steps`) is untouched and waits for Place 2.
- **Who:** `"students": "test"` in `content/places.json`. Set it to `"everyone"` before the first building day.
- **Look:** `body.px`, a scene behind the page, and a scene when the place is first built. Typing and story text are black on white.
- **Tests:** `clean_places_api`, `clean_places_ui`; `clean_island_api` and `clean_island_ui` now build Place 1 this way.

## The teacher dashboard, cleaned up (#30)

`"teacher": "clean"` in `content/island_page.json`. `public/js/teacher_home.js` is now a few lines that ask `GET /api/teacher/page` and load one of two scripts.

- **`teacher_home_clean.js`:** four things with nothing to click first. *Waiting on you* (as before, with tiles only for what this year uses). *This week*, one line a period: the week that is open, "Open week N's quizzes", four counts, Bring in scores, and a warning with a button when a period still opens on last year's dashboard. *The class*: map, trouble, myths this week, Place 1, gods, points, with a search box. A *Fate Wheel* button (last year's wheel, unchanged).
- **One student beside the list** (click a name): the Next line and week their own island shows (`GET /api/teacher/dashboard/student/:id`, worked out by `lib/week_list.js` and `lib/next_step.js`), their place to read at any time with Approve and Return when it is waiting, a draft that is not built yet, their founding trouble, quizzes with tries and Unlock, gods, points with the adjuster, and last year's edit box for name, period or password.
- **More tools:** Show the class; Reading practice (Oracle Trials and Labyrinth Logic); Fix; Set-up and progress; then "Last year", closed, holding every other card and box of the old page. Tools for a feature hidden in `show` (crews, settlement, pieces) are left out until that feature is on; "Island Approvals, every tab" still reaches them.
- **Nothing is removed.** All twenty cards and five boxes of `teacher.html` are moved, not deleted. `teacher.html` itself is unchanged.
- **`teacher_home_classic.js`** is the dashboard as it was. `"teacher": "classic"` brings it back. The older tests run against it (`ISLAND_CLASSIC=1`).
- **The dashboard's answer** gained `layout`, `show`, `this_week`, and `round` and `place` on each student; nothing was taken out of it. `routes/places.js` gained `overview()` and `forTeacher()`.
- **Tests:** `clean_teacher_api`, `clean_teacher_ui`.

## Place 3: the complication, with a mini game (session 11, December 29, 2026)

Branch `launch/place3`, on top of `launch/teacher-clean`. The full record is `LAUNCH_SET_BUILD_LOG.md` in the project; the plan is `PLACES_2_TO_5_PLAN_2026-12-29.md`.

- `content/places.json` now holds two places: 1 (kind `choice`) and 3 (kind `consequence`). Place 3 is `"students": "test"`, `"needs": [1]`, `"send": false`.
- A consequence: two openings (one for each Place 1 action), the scene both paths share, a mini game, the survival clue as a sentence of the scene, a free hint, a discovery, the mythology note. Built when the author has played it once for each opening and survived; the server replays the moves.
- The mini game is a ready-made game (`content/game_templates.json`) or a helper draft (`lib/ai_game.js`, `POST /api/places/mine/:place/game-draft`, table `place_game_drafts`). A game must keep the shape of a ready-made game or of one of its author's own drafts.
- The helper uses the period switch the older mini games use (`ai_helper_settings`; Island Approvals, Mini games). A Test Period reset switches it off.
- `public/place_builder.html` takes `?place=N`; with none it opens the place the student is on. `public/js/place_rules.js` takes the kind of place.
- The island's list follows the first place not built; each built place keeps a marker on the map.
- Tests: `later_place3_api`, `later_place3_ui`. `tests/run.sh` starts the server with `PLACES_ONLY=1` for every file not named `later_*`, so the older tests see Place 1 alone.
- **Clear and connected (December 29, after David tried it; fourth commit on this branch).** Part 2 is "Your choice comes back." Its question names the student's own Place 1 and both actions (`{place1}`, `{a}`, `{b}` in the content file). One opening is on the screen at a time, headed "For a player who chose "…"", with what the student wrote happened at Place 1 and what they said was different beside the box. A button starts the box from "Because you ". The checklist names each opening by its action (`ctx.first`). `firstChoice()` in `routes/places.js` now also gives Place 1's name and both results.
- **Place 1's line (same commit):** "One line: what will your island remember?" became "One line: what is different now because of this action?", with a line under it (who is with the player, who is angry, what they carry) that says the line comes back at Place 3. The wording is in `remember.ask`, `remember.help`, `remember.examples`. The teacher's reading says "What is different afterwards."

## The Place 1 choice reaches the mini game (session 12, December 29, 2026)

Branch `launch/place3-carry`, on top of `launch/place3`. David's answers: required for every Place 3; that player's opening must name the thing; the helper is asked for an item.

- **What it is:** one of the two players arrives at Place 3 already holding one item of the mini game, because of what they did at Place 1. The other finds it in the room. Kept on the place, beside the game: `carry_side` (`a` or `b`) and `carry_thing` (an item's id). Nothing is added to a game, so ready-made games, helper drafts and the older mini games keep their shape. No database change.
- **The engine (`public/js/minigame.js`):** `newState(game, carrying)` and `findWin(game, maxStates, carrying)` take an optional list of items already in hand. Such an item is in `carrying` from the first move and not in the room; no `picks_up` rule fires for it. Left out, the engine runs as before. `StepRules.gameWon(game, moves, carrying)` passes it on.
- **The rules (`public/js/place_rules.js`):** `carried`, `carriedThing`, `startFor(place, side)`, `carryChoices(game)` (every item in plain sight that no rule makes appear, with `ok` when a player who arrives holding it can still survive), `carryIssue(place, required)`, `won(place, moves, side)`. Two checks: `carried` (in the Mini game part) and `named` (in part 2: the opening of that player holds the thing's name, word for word, capitals ignored). `playKey` includes who holds what only when it is set.
- **The form (`content/places.json`):** `game.carried` is `"required"` for Place 3 (`"optional"` and left out also work), `game.carry` holds the words the page asks with, `game.describe.help` the line above the helper's box.
- **The route:** `POST /api/places/mine/:place/play` replays the moves from that opening's own start. `GET /api/places/mine` marks each game with `carry` (true when something in it can be held); with `"required"` the page offers only those, which today is The Locked Gate and helper drafts. The Riddle Keeper and Two Doors have nothing to pick up.
- **The helper:** for such a place a fixed note is added to the helper's instructions (`CARRY_NOTE` in `routes/places.js`, passed as the third argument of `AI.draftGame`): include an item one reader can start with, winnable both ways, never won by a `picks_up` of that item. A draft with nothing a player could arrive holding goes back to the helper once, then is thrown away without using a draft. Still only the student's sentence is sent as the message. The older mini games' helper is unchanged.
- **The page:** under the rules of the game, "Your Place 1 choice reaches this room": who (two buttons named by the Place 1 actions), what (the things that work), then one line saying who starts with it and who finds it. Part 2 shows "What they arrive holding" for the opening on screen. In play that player is told what they arrive holding.
- **A Place 3 built before this** stays built; its list shows one thing left until its author chooses who holds what.
- **Tests:** `later_place3_api`, `later_place3_ui`; the stand-in for the Claude API (`tests/lib/mock-claude.js`) gained `itemless`.

## Building on the room: a menu beside it (session 13, December 30, 2026)

Branch `launch/room-builder`, on top of `launch/place3-carry`. David asked for it after the first real helper draft: a student asked for a maze and the helper could not make one. A maze needs more walls than a game's twelve things, and a student could not add any.

- **What a student can do** (Place 3, Mini game part, beside the room): Move things (as before); add a Wall; add another of a gate, hazard or way out that is already in the room; take away a wall or anything they added. One tool is chosen, then squares are tapped. Up to 40 things can be added.
- **A copy follows the rules of the thing it copies** and takes its name and picture. Things that can be copied: an obstacle or a place in plain sight, with no question, where every rule that mentions it is its own. Items and characters cannot be copied yet.
- **Data:** a thing the author added has `of`: `'WALL'`, or the id of the thing it is another one of. The rules of copies are written after the game's own rules. `StepRules.cleanGame(g, o)` keeps a bigger game and `of` only when asked (`PlaceRules.cleanGame` asks); the older mini games call it as before and keep twelve things.
- **The rules (`public/js/place_rules.js`):** `shapeIssue(game, from, build)` replaces the strict shape check for places: the game it started from, plus walls, copies with exactly their rules, and plain walls taken out. `rebuild(game, from)` brings copies up to date after any change. `parts`, `removable`, `newId`, `plain`, `copyable`. `gameIssues` takes `build` as a fourth argument.
- **The form (`content/places.json`):** `game.build` = `{ max_added, helper_walls, title, help }`. Left out, a game keeps exactly its things, as before.
- **The helper:** for a place with `game.build`, plain walls do not count toward its twelve things (up to `helper_walls`, 30), and a note in its instructions says how to lay out a maze (`wallNote` in `routes/places.js`). Not tried with a real key.
- **The page:** walls share one line under "Make it yours" for each look of wall; a copy has no line of its own. Only the game's own rules are listed, with one line saying copies follow them.
- **This is the start of a parts menu.** More pieces (key and gate, guard with a question, exit) can be added to the same menu later.
- **Tests:** `later_place3_api`, `later_place3_ui`; the stand-in for the Claude API gained `hedgemaze`.

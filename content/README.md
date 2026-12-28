# Game content

Quests, gods, monsters, mini-game templates and the Oracle trial format, as JSON.
Edit these files to change content without touching code.

**Why this folder isn't called `data/`:** on Railway the persistent volume (the
database and uploads) is mounted at `/app/data`, which would hide a `data/`
folder shipped with the code. Keep content out of `data/`.

**Quizzes (`quizzes.json`):** the reading quizzes, their answer keys and the reading
clusters. The notes at the top of the file say how to add a question or a quiz.
Never change a quiz's `key` or a question's `id` once students have taken it:
their attempts are stored under those names.

**Gods (`gods.json`):** the 13 gods and how each is won. `rule.need` is how many of
a god's ways a student must do (two). A god's `ways` can be `quiz`, `frame`, `work`
(its side quest or an appearance in an approved piece), `side_quest` or `site`; a
god with no `ways` listed offers quiz, frame and work. To loosen or tighten the
rule, change it here and redeploy: who has won a god is worked out from what
students have done each time, so nothing has to be repaired. A quest in
`island_quests.json` with `"god": "<key>"` is that god's side quest.

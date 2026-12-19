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

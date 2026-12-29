#!/usr/bin/env bash
# Runs the Odyssey to Olympus test scripts against a throwaway copy of the app.
#
#   tests/run.sh            API tests (fast, about 2 minutes)
#   tests/run.sh ui         browser tests (needs Playwright + Chromium)
#   tests/run.sh all        both
#   tests/run.sh tests/api/stage7_api.js ...   just these files
#
# It never touches your real database: the app is copied into a temporary
# folder, started on a fresh database with test accounts, and a stand-in for
# the Claude API answers the AI-helper tests. Set KEEP=1 to keep the folder
# (server log, screenshots) afterwards.
set -uo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${TEST_PORT:-4200}"
MOCK_PORT="${MOCK_PORT:-4300}"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/odyssey-test.XXXXXX")"
export TEST_BASE="http://localhost:$PORT" RNG_FILE="$WORK/rng.json" SHOTS_DIR="$WORK/shots" MOCK_LOG="$WORK/mock_requests.json" MOCK_PORT
SERVER_PID=""; MOCK_PID=""

cleanup() {
  [ -n "$SERVER_PID" ] && kill "$SERVER_PID" 2>/dev/null
  [ -n "$MOCK_PID" ] && kill "$MOCK_PID" 2>/dev/null
  if [ "${KEEP:-0}" = "1" ]; then echo "Kept: $WORK"; else rm -rf "$WORK"; fi
}
trap cleanup EXIT

if curl -s -m 2 "http://localhost:$PORT" >/dev/null 2>&1; then
  echo "Port $PORT is already in use. Stop that server or set TEST_PORT." >&2; exit 1
fi

# ── A copy of the app with its own fresh database ────────────────────────────
mkdir -p "$WORK/app" "$SHOTS_DIR"
cp -r "$REPO/server.js" "$REPO/database.js" "$REPO/package.json" "$REPO/routes" "$REPO/lib" "$REPO/content" "$REPO/public" "$WORK/app/"
ln -s "$REPO/node_modules" "$WORK/app/node_modules"
echo '[]' > "$RNG_FILE"

# The older tests run against the island page as it was, with every feature shown and the sample quests on.
# Files named clean_* run against the page as students get it (content/island_page.json), with Place 1 as the
# only place. Files named later_* run against that page with every place that has a form (content/places.json).
CLASSIC=1
PLACES=1
start_server() {
  (cd "$WORK/app" && PLACES_ONLY="$PLACES" ANTHROPIC_API_KEY=test-key ANTHROPIC_BASE_URL="http://localhost:$MOCK_PORT" PORT="$PORT" SHOW_SAMPLE_QUESTS="$CLASSIC" ISLAND_CLASSIC="$CLASSIC" \
    exec node -r "$REPO/tests/lib/rng-preload.js" server.js >> "$WORK/server.log" 2>&1) &
  SERVER_PID=$!
  for _ in $(seq 1 60); do
    curl -s -m 3 "http://localhost:$PORT/api/health" | grep -q ready && return 0
    sleep 1
  done
  echo "The server did not start. Last lines of its log:" >&2; tail -20 "$WORK/server.log" >&2; exit 1
}
stop_server() {
  sleep 3   # let the debounced database save finish
  kill "$SERVER_PID" 2>/dev/null; wait "$SERVER_PID" 2>/dev/null; SERVER_PID=""
}

node "$REPO/tests/lib/mock-claude.js" > "$WORK/mock.log" 2>&1 &
MOCK_PID=$!

echo "Setting up a fresh test database…"
start_server
node "$REPO/tests/lib/setup-accounts.js" || exit 1
stop_server
(cd "$WORK/app" && node "$REPO/tests/lib/setup-buildings.js" "$WORK/app/odyssey_game.db") || exit 1
start_server

# ── Which tests ──────────────────────────────────────────────────────────────
API_TESTS=(security_api island_api voyage_api stage3_api stage4a_api stage4b_api stage7_api stage8_api rotg_paths_api p1_home_api p2_crews_api p3_trouble_api p4_points_api save_pacing_api p5_quizzes_api p6_gods_api dash_api p7_settlement_api p8_quests_api p9_relics_api practice_api step_template_api steps_api credits_api clean_island_api clean_places_api clean_teacher_api later_place3_api)
UI_TESTS=(island_ui voyage_ui stage3_ui stage4a_ui stage4b_ui stage5_ui stage6_ui stage7_ui stage8_ui rotg_ui rotg_notimer_ui p1_home_ui p2_crews_ui p3_trouble_ui p4_points_ui p5_quizzes_ui p6_gods_ui dash_ui p7_settlement_ui p8_quests_ui p9_relics_ui practice_ui step_template_ui steps_ui credits_ui clean_island_ui clean_places_ui clean_teacher_ui later_place3_ui)
FILES=()
case "${1:-api}" in
  api) for t in "${API_TESTS[@]}"; do FILES+=("$REPO/tests/api/$t.js"); done ;;
  ui)  for t in "${UI_TESTS[@]}"; do FILES+=("$REPO/tests/ui/$t.js"); done ;;
  all) for t in "${API_TESTS[@]}"; do FILES+=("$REPO/tests/api/$t.js"); done
       for t in "${UI_TESTS[@]}"; do FILES+=("$REPO/tests/ui/$t.js"); done ;;
  *)   for f in "$@"; do FILES+=("$(cd "$(dirname "$f")" && pwd)/$(basename "$f")"); done ;;
esac

# ── Run them ─────────────────────────────────────────────────────────────────
FAILED=()
for f in "${FILES[@]}"; do
  name="$(basename "$f" .js)"
  want=1; places=1; case "$name" in clean_*) want=0 ;; later_*) want=0; places="" ;; esac
  if [ "$want" != "$CLASSIC" ] || [ "$places" != "$PLACES" ]; then stop_server; CLASSIC="$want"; PLACES="$places"; start_server; fi
  echo; echo "━━ $name"
  out="$(cd "$WORK" && timeout 600 node "$f" 2>&1)"; code=$?
  # VERBOSE=1 prints every check, not only the failed ones
  if [ "${VERBOSE:-0}" = "1" ]; then echo "$out"; else echo "$out" | grep -E '✗|CRASH|FAIL|PROBLEMS|failed$' || true; fi
  # A test fails if it crashed, exited non-zero, or printed any ✗ line
  if [ $code -ne 0 ] || echo "$out" | grep -qE '✗|CRASH|FAIL'; then FAILED+=("$name"); echo "$out" > "$WORK/$name.log"; fi
done

echo
if [ ${#FAILED[@]} -eq 0 ]; then echo "All ${#FILES[@]} test files passed."; exit 0; fi
echo "${#FAILED[@]} of ${#FILES[@]} test files failed: ${FAILED[*]}"
echo "Full output is in $WORK/<name>.log (run with KEEP=1 to keep it)."
exit 1

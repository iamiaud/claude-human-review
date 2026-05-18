#!/usr/bin/env bash
# Session review hook — returns in <0.5s; heavy work runs in detached subprocess.

ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
cd "$ROOT" || exit 0

# Exclude TO_BE_REVIEWED.md so writing it doesn't invalidate the hash
CHANGES=$(git status --porcelain 2>/dev/null | grep -v '^??' | grep -v 'TO_BE_REVIEWED.md')
[ -z "$CHANGES" ] && exit 0

GIT_DIR=$(git rev-parse --git-dir 2>/dev/null) || exit 0
STATE_HASH=$(printf '%s' "$CHANGES" | sha256sum | cut -c1-16)
HASH_FILE="$GIT_DIR/claude-review-hash"
TS_FILE="$GIT_DIR/claude-review-ts"

# Dedup by git state hash — skip if nothing changed since last entry
[ -f "$HASH_FILE" ] && [ "$(cat "$HASH_FILE")" = "$STATE_HASH" ] && exit 0

# Cooldown — at most one entry per 30 minutes regardless of how many turns fire
if [ -f "$TS_FILE" ]; then
  LAST_TS=$(cat "$TS_FILE" 2>/dev/null || echo 0)
  NOW=$(date +%s)
  AGE=$((NOW - LAST_TS))
  [ "$AGE" -lt 1800 ] && exit 0
fi

# Mark hash + timestamp before spawning worker
printf '%s' "$STATE_HASH" > "$HASH_FILE"
printf '%s' "$(date +%s)" > "$TS_FILE"

# Write context to temp file for the worker (avoids quoting issues passing large strings)
CTX=$(mktemp /tmp/session-review-XXXXXX)
{
  printf 'ROOT=%s\n'         "$ROOT"
  printf 'BRANCH=%s\n'       "$(git branch --show-current 2>/dev/null || echo unknown)"
  printf 'DATE=%s\n'         "$(date '+%Y-%m-%d %H:%M')"
} > "$CTX"
git diff HEAD --stat 2>/dev/null | head -30 >> "$CTX"
printf '\n---DIFF---\n' >> "$CTX"
git diff HEAD 2>/dev/null | head -200 >> "$CTX"
printf '\n---CHANGES---\n' >> "$CTX"
printf '%s\n' "$CHANGES" >> "$CTX"

# Spawn fully detached worker — hook exits immediately
WORKER=/home/i-amiaud-plachy/.claude/hooks/session-review-worker.sh
setsid bash "$WORKER" "$CTX" "$ROOT" "$HASH_FILE" > /dev/null 2>&1 &
disown

exit 0

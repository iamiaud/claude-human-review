# review-queue — legacy v1

SessionEnd-based approach: on session close, a detached worker calls `claude -p haiku`
with `git diff HEAD | head -200` to generate a TO_BE_REVIEWED.md entry. Haiku has no
session context — it reverse-engineers intent from the diff.

Replaced by: Stop hook (commit-triggered) + session Claude writes the entry directly.

## Files

- `hooks/session-review.sh` — SessionEnd hook: dedup, cooldown, spawns worker
- `hooks/session-review-worker.sh` — detached worker: calls Haiku, prepends entry
- `skills/review-queue/SKILL.md` — /review-queue skill: reads findings, plans fixes
- `skills/review-queue/REFERENCE.md` — entry format spec (read-focused)

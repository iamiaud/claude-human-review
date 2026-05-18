# claude-human-review

**Your AI ships fast. Too fast. This puts a human checkpoint after every commit.**

Every time Claude commits code, it gets blocked until it writes a structured review entry — a checklist of things only a human can verify. You open the UI, go through each item, write what's wrong, and the agent picks it up, fixes it, and loops back for re-check.

Works for any project: backend APIs, CLI tools, database migrations, config changes, frontend — anything where you want a human to sign off before moving on.

---

## The loop

```
Claude commits
  → blocked by stop hook
  → writes TO_BE_REVIEWED.md entry
    (checklist of things to verify + commit hash)

You open localhost:7331
  → step through each item one by one
  → do what's asked — run a command, hit an endpoint, open a page
  → write what you found

No issues?  → entry deleted, queue stays clean
Has issues? → /review-queue in Claude Code
              → agent reads findings, fixes, commits
              → new entry auto-created for re-check
              → repeat until clean
```

---

## Install

```bash
npx claude-human-review install
```

Registers the stop hook in `~/.claude/settings.json`. The next commit Claude makes triggers the first entry.

**Requires:** Node ≥ 18 · [Claude Code](https://claude.ai/code)

---

## What the checklists look like

The agent writes concrete, actionable items — things you physically do, not things derivable from reading code.

**Backend / API**
```
- [ ] **POST /api/segment** — run `curl -X POST http://localhost:8000/api/segment -d '{...}'`; does it return `{"status":"queued","job_id":"..."}` within 200ms?
- [ ] **Error handling** — send a malformed body; does it return 422 with a readable message rather than a 500?
```

**CLI tool**
```
- [ ] **Register flag** — run `npx claude-human-review --register /tmp/test.md` while server is running; does the terminal exit immediately (ping succeeded)?
- [ ] **Unknown flag** — run `npx claude-human-review --wat`; does it print a helpful error?
```

**Database migration**
```
- [ ] **Schema applied** — connect to the DB and run `\d users`; is the new `last_login_at` column present with type `timestamptz`?
- [ ] **Existing rows** — do rows created before the migration have `NULL` (not a broken default) in that column?
```

**Config / infra**
```
- [ ] **Env var picked up** — restart the service with `MEMORY_THRESHOLD_PERCENT=80`; does the startup log show "Memory threshold: 80%"?
```

---

## Web UI bonus: live app in the review screen

For projects with a running dev server, entries can include an `App URL`. The review UI splits into form + live iframe — you interact with the actual app without leaving the review screen.

```markdown
App URL: http://localhost:3000
```

Click the **Inspect** button in the iframe toolbar to hover over any element and see its React component name and HTML — no DevTools needed.

---

## Start the UI

```bash
npx claude-human-review
```

Opens `http://localhost:7331`. All pending entries are waiting.

---

## Multi-project

Register any project while the server is running:

```bash
npx claude-human-review --register /path/to/project/TO_BE_REVIEWED.md
```

Pings the daemon and exits immediately. All projects appear in the sidebar.

---

## Process findings

Run in Claude Code once you've filled in findings:

```
/review-queue
```

The agent reads every actionable entry, shows a numbered issue list, asks which to fix, works through them, deletes the entries, and commits — triggering new review entries for re-check.

---

## Entry format

Entries live in `TO_BE_REVIEWED.md` at your project root. Claude writes them; you fill in `### Your Findings`.

```markdown
## 2026-05-18 15:00 — main
> **Status:** `[ ] PENDING` — fill in Your Findings below, then run `/review-queue`
> Commit: abc1234ef

### What Changed
- `api/routers/segment.py` — added job queue with memory threshold guard

### 🤖 Agent asks you to check
- [ ] **Queue at limit** — set `MAX_HEAVY_CONCURRENT=1`, start two segment jobs back-to-back; does the second return 503 with `{"detail":"Server at capacity"}`?
- [ ] **Memory guard** — does the startup log show the configured threshold?

### Your Findings
**Bugs found:**
- Second job returns 500 instead of 503

**Overall verdict:** `[ ] Looks good` · `[x] Has issues` · `[ ] Needs rework`
```

Full format spec: [`skills/review-queue/REFERENCE.md`](skills/review-queue/REFERENCE.md)

---

## License

MIT

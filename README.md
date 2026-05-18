# review-queue

> A Claude Code stop hook that turns every commit into a structured human review — with a local UI to step through checklist items, collect findings, and feed them back to the agent.

## How it works

```
you commit code
  → Claude writes a TO_BE_REVIEWED.md entry (checklist + commit hash)
  → review-queue UI opens at localhost:7331
  → you step through items, interact with the live app in an iframe
  → "Looks good" → entry deleted  |  "Has issues" → findings saved
  → /review-queue in Claude Code → agent reads findings, fixes, commits
  → new entry created for re-review → repeat until clean
```

## Install

```bash
npx review-queue install
```

This does two things:
1. Writes `~/.claude/hooks/session-review-stop.sh` — fires on every new commit, blocks Claude until the entry is written
2. Patches `~/.claude/settings.json` to register the hook

**Requires:** Node ≥ 18, [Claude Code](https://claude.ai/code)

## Start the UI

```bash
npx review-queue
```

Opens `http://localhost:7331`. Each pending entry from `TO_BE_REVIEWED.md` becomes a step-by-step checklist. When your app is running, entries with an `App URL` show it in an embedded iframe — including a click inspector for React components.

## Multi-project

Run once per project to register it:

```bash
npx review-queue --register /path/to/project/TO_BE_REVIEWED.md
```

If the server is already running, it pings the daemon and exits immediately. All registered projects appear in the sidebar switcher at `localhost:7331`.

## Process findings

Once you've filled in findings, run in Claude Code:

```
/review-queue
```

The agent reads every actionable entry, presents a numbered issue list, asks for confirmation, fixes each item, deletes the entry, and commits — triggering a new review entry for re-check.

## Entry format

Entries live in `TO_BE_REVIEWED.md` at your project root. Claude writes them; you fill in `### Your Findings`; the agent reads them back.

```markdown
## 2026-05-18 15:00 — main
> **Status:** `[ ] PENDING` — fill in Your Findings below, then run `/review-queue`
> Commit: abc1234ef

### What Changed
- `src/foo.ts` — added upload progress bar

### 🤖 Agent asks you to check
- [ ] **Progress bar** — upload a file; bar should reach 100% then disappear

### Your Findings
**Bugs found:**
- Bar stays visible after upload completes

**Overall verdict:** `[ ] Looks good` · `[x] Has issues` · `[ ] Needs rework`
```

Format spec: [`~/.claude/skills/review-queue/REFERENCE.md`](skills/review-queue/REFERENCE.md)

## Skills installed

| Skill | Trigger | What it does |
|-------|---------|--------------|
| `/review-queue` | manual | Reads findings → fixes → commits |
| `/write-review-entry` | manual | Write an entry for the current commit without a new commit |

## License

MIT

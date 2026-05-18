# claude-human-review

**Your AI ships fast. Too fast. This puts a human checkpoint after every commit.**

Every time Claude commits code, it gets blocked until it writes a structured review entry. You open the UI, step through what changed with the live app right there, write what's broken — and the agent picks it up, fixes it, and loops back for re-check.

No more "looks good to me" reviews you did at 2am. No more bugs discovered three commits later.

---

## The loop

```
Claude commits
  → blocked by stop hook
  → writes TO_BE_REVIEWED.md entry (checklist + commit hash)

You open localhost:7331
  → step through each checklist item
  → live app embedded in the UI — interact with it directly
  → write findings inline

No issues?  → entry deleted, queue stays clean
Has issues? → /review-queue in Claude Code
              → agent reads your findings, fixes, commits
              → new entry auto-created for re-check
              → repeat until clean
```

---

## Install

```bash
npx claude-human-review install
```

That's it. The stop hook is registered in `~/.claude/settings.json`. The next time Claude makes a commit, it writes the first entry.

**Requires:** Node ≥ 18 · [Claude Code](https://claude.ai/code)

---

## What you get

**🔒 Mandatory review after every commit**
The stop hook blocks Claude's session until the entry is written. No commit goes unreviewed.

**📋 Structured checklists**
The agent writes what it changed and what you specifically need to verify — not a vague "please test". Each item is a concrete, testable action.

**🖥️ Live app in the review UI**
Entries with an `App URL` embed the running app in a split-pane view. Click around, trigger the actual behaviour, write findings without leaving the review screen.

**🔍 React component inspector**
Click the Inspect button in the iframe toolbar. Hover over any element to see its React component name and outerHTML — no DevTools needed.

**✅ Clean queue by design**
Mark an entry "Looks good" → it disappears. Only unresolved issues stay in the file. No graveyard of RESOLVED entries to scroll past.

**🔗 Commit-linked entries**
Every entry includes the commit hash. The agent can run `git show <hash>` to get full diff context when fixing — even across sessions.

---

## Start the UI

```bash
npx claude-human-review
```

Opens `http://localhost:7331`. All pending entries from `TO_BE_REVIEWED.md` are waiting.

---

## Multi-project

Register any project while the server is already running:

```bash
npx claude-human-review --register /path/to/other-project/TO_BE_REVIEWED.md
```

Pings the running daemon and exits immediately. All projects appear in the sidebar — click to switch.

---

## Process findings

Once you've filled in what's broken, go to Claude Code and run:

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
- `src/UploadBar.tsx` — progress bar clears on completion

### 🤖 Agent asks you to check
- [ ] **Progress bar** — upload a file; does the bar reach 100% then disappear cleanly?

### Your Findings
**Bugs found:**
- Bar stays visible after upload completes on slow connections

**Overall verdict:** `[ ] Looks good` · `[x] Has issues` · `[ ] Needs rework`
```

Full format spec: [`skills/review-queue/REFERENCE.md`](skills/review-queue/REFERENCE.md)

---

## License

MIT

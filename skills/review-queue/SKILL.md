---
name: review-queue
description: Reads TO_BE_REVIEWED.md review queue, extracts human findings from annotated entries, presents a numbered issue list, asks for confirmation, plans and fixes each item, then marks entries resolved. Use when the user runs /review-queue or asks to process the review queue or act on human review feedback.
---

# /review-queue

## Step 1 — Read the queue

Read `TO_BE_REVIEWED.md` from the project root. If absent, tell the user and stop.

## Step 2 — Find actionable entries

An entry is **actionable** when its `### Your Findings` section has at least one non-empty bullet (anything other than a lone `-`).

See [REFERENCE.md](REFERENCE.md) for the exact entry format and parsing rules.

## Step 3 — Summarise before acting

Show a compact table, then a **flat numbered list of every issue + suggestion**:

```
┌─ Review Queue ──────────────────────────────────────────┐
│ 1. 2026-05-15 18:30 — feat/biontech-design  [Has issues]│
│ 2. 2026-05-14 09:00 — feat/biontech-design  [Looks good]│
│ N entries still PENDING (not yet filled in)             │
└─────────────────────────────────────────────────────────┘

Issues to fix:
  1. [entry date] — Upload progress bar stuck after GCS upload completes
  2. [entry date] — Layout shift in PreviewZone on mobile viewport

Suggestions (discuss before fixing):
  A. [entry date] — Consider adding a retry button on upload failure
```

Ask: **"Should I fix all issues? Any to skip or re-order?"** — wait for the user's answer.

## Step 4 — Plan

For confirmed issues, create a plan (one task per issue). Each task must name the specific file/component to change.

## Step 5 — Execute

Work through each task. One sentence per fix noting what changed.

## Step 6 — Mark entries resolved

In `TO_BE_REVIEWED.md`, for each entry you acted on:
- Replace `` `[ ] PENDING` `` → `` `[x] RESOLVED — YYYY-MM-DD` ``
- Append under `Your Findings`:
  ```
  **Agent response:** [one-line summary of fixes applied]
  ```

Do NOT delete entries — preserve the full history.

## Step 7 — Final report

State: issues fixed, suggestions deferred (with reason), entries still awaiting human review.

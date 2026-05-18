# Entry Format Reference

## TO_BE_REVIEWED.md structure

The file has a 4-line header, then entries prepended newest-first:

```markdown
# To Be Reviewed

Agent review requests, newest at top. Fill in **Your Findings**, then run `/review-queue`.

## 2026-05-15 18:30 — feat/biontech-design
> **Status:** `[ ] PENDING` — fill in Your Findings below, then run `/review-queue`

### What Changed
- `frontend/.../PreviewZone.tsx` — added upload progress bar

### 🤖 Agent asks you to check
*I cannot verify these from code — please test in the running app:*

- [ ] **Upload progress bar** — upload a .tif file; bar should fill to 100% then disappear

### Your Findings
<!-- ✏️ Fill this in after testing, then run /review-queue to create a fix plan -->

**Bugs found:**
- Progress bar stays visible after upload completes

**Visual / UX issues:**
-

**Suggestions or improvements:**
- Add a retry button on failure

**Other notes for the agent:**
-

**Overall verdict:** `[ ] Looks good` · `[x] Has issues` · `[ ] Needs rework`

---
```

## Parsing rules

### Detecting actionable entries

An entry is actionable when **any** of these fields has a non-empty bullet:
- `Bugs found:` — line under it is not just `-`
- `Visual / UX issues:` — same
- `Suggestions or improvements:` — same
- `Other notes for the agent:` — same

A lone `-` with no text = empty. Anything else = filled in.

### Reading the Overall verdict

Look for the checked box in the verdict line:
- `` `[x] Looks good` `` → no issues but may have suggestions
- `` `[x] Has issues` `` → bugs or UX problems to fix
- `` `[x] Needs rework` `` → significant problems, may need architectural rethink

If no box is checked → treat as "Has issues" if findings are non-empty.

### Bugs vs suggestions

- **Bugs / UX issues** → fix automatically (after user confirms)
- **Suggestions** → present to user first, ask whether to implement — don't auto-fix

### Marking resolved

Replace the status line:
```
> **Status:** `[ ] PENDING` — fill in ...
```
with:
```
> **Status:** `[x] RESOLVED — 2026-05-15`
```

Append the agent response as the last line of `Your Findings`, before `**Overall verdict:**`:
```
**Agent response:** Fixed upload progress bar cleanup in PreviewZone.tsx; deferred retry-button suggestion.
```

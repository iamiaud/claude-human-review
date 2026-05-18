# To Be Reviewed

Agent review requests, newest at top. Fill in **Your Findings**, then run `/review-queue`.

## 2026-05-18 12:00 — main
> **Status:** `[ ] PENDING` — fill in Your Findings below, then run `/review-queue`

### What Changed
- `index.js` — Added colored pill badges (Bug/Visual/Suggestion/Other) above each findings textarea
- `index.js` — Added iframe split layout when entry contains `App URL:` — form left, live app right
- `index.js` — Auto-navigates iframe to path parsed from "How to get there" text (e.g. `/preprocess`)

### 🤖 Agent asks you to check
*I cannot verify these from code — please test in the running app:*

- [ ] **Color badges render** — Open `http://localhost:7331`; on the item view, do the four finding labels show as colored pills? BUG=red, VISUAL/UX=amber, SUGGESTION=indigo, OTHER=slate.
- [ ] **Badge colors in light mode** — Toggle to Day mode; do badge backgrounds shift to their light variants (pale red, pale yellow, pale indigo, pale slate) with readable text?
- [ ] **Iframe appears with App URL** — Add `App URL: http://localhost:3000` after the status line in a TO_BE_REVIEWED entry; reload the popup; does the main panel split into form (left) + iframe (right)?
- [ ] **Iframe path navigation** — With App URL set and an item whose "How to get there" mentions `` `/preprocess` ``; does the iframe load `http://localhost:3000/preprocess` automatically?
- [ ] **Open tab link** — Does the `↗ Open tab` link above the iframe open the URL in a new browser tab?
- [ ] **No iframe without App URL** — Entries without `App URL:` show the form full-width with no iframe panel.
- [ ] **Layout integrity** — Does the split layout look correct at normal browser width? Does the form panel scroll independently from the iframe?

### Your Findings
<!-- ✏️ Fill this in after testing, then run /review-queue to create a fix plan -->

**Bugs found:**
-

**Visual / UX issues:**
-

**Suggestions or improvements:**
-

**Other notes for the agent:**
-

**Overall verdict:** `[ ] Looks good` · `[ ] Has issues` · `[ ] Needs rework`

---

# To Be Reviewed

Agent review requests, newest at top. Fill in **Your Findings**, then run `/review-queue`.

## 2026-05-18 14:00 — main
> **Status:** `[ ] PENDING` — fill in Your Findings below, then run `/review-queue`
App URL: http://localhost:7331

### What Changed
- `index.js` — Inspector is now **off by default** (`active = false` in injected script); all hover/click listeners guard on `active`
- `index.js` — `toggleInspector()` Alpine method flips `inspectorMode` and posts `rq-inspector-toggle` message to `.app-iframe` iframe
- `index.js` — `inspect-toggle-btn` added to iframe top bar: teal when inspector active, muted text when off
- `index.js` — Injected script listens for `rq-inspector-toggle` postMessage and toggles `active` flag accordingly
- `index.js` — Top bar and inspect bar only render when `entry.appUrl` is set

### 🤖 Agent asks you to check
*I cannot verify these from code — please test in the running app:*

- [ ] **Inspector off by default** — With an entry that has `App URL:` set and frontend running, does the iframe load without any teal outline or click interception? Can you click buttons/links in the app normally?
- [ ] **Toggle button visible** — Does the top bar above the iframe show an "Inspect" toggle button? Is it muted/grey when inactive?
- [ ] **Activate inspector** — Click the Inspect button; does it turn teal? Does the hover outline now appear when mousing over iframe elements?
- [ ] **Click fires inspector** — With inspector active, click an element; does the inspect bar slide in with component name + HTML?
- [ ] **Deactivate inspector** — Click the Inspect button again; does it go muted? Does the hover outline disappear? Can you interact with the app normally again?
- [ ] **No top bar without App URL** — Entries without `App URL:` show no iframe, no top bar, no inspect button.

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

## 2026-05-18 13:00 — main
> **Status:** `[ ] PENDING` — fill in Your Findings below, then run `/review-queue`
App URL: http://localhost:7331

### What Changed
- `index.js` — Added `/proxy` Express route: fetches target HTML server-side, injects teal hover-outline + click-listener script before `</body>`
- `index.js` — `iframeSrc` getter now routes through `/proxy?url=...` so injected script runs in iframe context
- `index.js` — Alpine `init()` listens for `postMessage` from iframe, sets `inspected` state on click
- `index.js` — Inspector panel (`inspect-bar`) shows React component name + HTML snippet + Copy/Dismiss buttons above iframe

### 🤖 Agent asks you to check
*I cannot verify these from code — please test in the running app:*

- [ ] **Teal hover outline** — With an entry that has `App URL:` set and frontend running, hover over elements in the iframe; does a teal outline follow the cursor?
- [ ] **Click fires inspector** — Click any element in the iframe; does the inspector bar slide in above the iframe?
- [ ] **React component name** — Does the component name show in teal with angle brackets (e.g. `<PreviewZone>`)? If the element has no React component, does it show `(no component)` gracefully?
- [ ] **HTML snippet** — Does the HTML block show the clicked element's `outerHTML` with green glow text? Is it capped at ~2000 chars for large elements?
- [ ] **Copy component button** — Does clicking "Copy component" put `<ComponentName>` on the clipboard?
- [ ] **Copy HTML button** — Does clicking "Copy HTML" copy the full HTML snippet?
- [ ] **Dismiss** — Does clicking ✕ hide the inspector bar?
- [ ] **No inspector without App URL** — Entries without `App URL:` show no inspector bar and no proxy routing.
- [ ] **Proxy fallback** — If the app isn't running (connection refused), does the proxy return a readable error rather than hanging?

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

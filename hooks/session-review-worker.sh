#!/usr/bin/env bash
# Worker called by session-review.sh — runs detached, takes its time.

CTX="$1"
ROOT="$2"
HASH_FILE="$3"

[ -f "$CTX" ] || exit 1
cd "$ROOT" || exit 1

# Parse context file
ROOT=$(grep '^ROOT=' "$CTX" | cut -d= -f2-)
BRANCH=$(grep '^BRANCH=' "$CTX" | cut -d= -f2-)
DATE=$(grep '^DATE=' "$CTX" | cut -d= -f2-)
DIFF_STAT=$(awk '/^---DIFF---/{found=1; next} found && /^---CHANGES---/{exit} found{print}' "$CTX")
CHANGES=$(awk '/^---CHANGES---/{found=1; next} found{print}' "$CTX")

rm -f "$CTX"

REVIEW_FILE="$ROOT/TO_BE_REVIEWED.md"

PROMPT="You are writing a human review request entry for agentic coding work on a Next.js + FastAPI cell-segmentation pipeline app.

The human reviewer will:
1. Open the running app and test the items you list
2. Fill in bugs/issues they find in \"Your Findings\"
3. Run /review-queue — an agent skill that reads their notes and creates a fix plan

CRITICAL — the '🤖 Agent asks you to check' section must ONLY contain things requiring human eyes:
- Does this UI element render correctly? (layout, colors, alignment)
- Does this interaction work? (click this, expect that)
- Does this edge case behave well? (what if the file is empty / large / wrong format)
- Does this NOT break the existing flow? (name the specific flow to test)
Do NOT list things verifiable by code analysis alone.

Be SPECIFIC: name actual screens (e.g. /preprocess page), components (e.g. GcsDownloadOverlay), or user actions.

Branch: $BRANCH
Date: $DATE

Changed files:
$CHANGES

Diff stat:
$DIFF_STAT

Output ONLY plain markdown. Do NOT wrap in code fences (no \`\`\`markdown, no \`\`\`). No preamble, no trailing text.

Write ONLY this exact markdown block, no text before or after:

## $DATE — $BRANCH
> **Status:** \`[ ] PENDING\` — fill in Your Findings below, then run \`/review-queue\`

### What Changed
[one line per changed file: \`path/to/file\` — specific description]

### 🤖 Agent asks you to check
*I cannot verify these from code — please test in the running app:*

- [ ] **[Short label]** — [Concrete action + what correct behaviour looks like]
- [ ] ...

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

**Overall verdict:** \`[ ] Looks good\` · \`[ ] Has issues\` · \`[ ] Needs rework\`

---"

ENTRY=$(claude -p --model claude-haiku-4-5-20251001 "$PROMPT" </dev/null 2>/dev/null) || exit 0
[ -z "$ENTRY" ] && exit 0
# Strip code fence wrapping that Haiku sometimes adds despite instructions
ENTRY=$(printf '%s' "$ENTRY" | sed '/^```/d')

[ ! -f "$REVIEW_FILE" ] && printf '# To Be Reviewed\n\nAgent review requests, newest at top. Fill in **Your Findings**, then run `/review-queue`.\n\n' > "$REVIEW_FILE"

TMP=$(mktemp)
{ head -4 "$REVIEW_FILE"; printf '\n%s\n' "$ENTRY"; tail -n +5 "$REVIEW_FILE"; } > "$TMP" && mv "$TMP" "$REVIEW_FILE"

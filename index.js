#!/usr/bin/env node

const express = require('express');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const PORT = process.env.REVIEW_PORT || 7331;
const REVIEW_FILE = path.resolve(process.cwd(), 'TO_BE_REVIEWED.md');

// --- Parser ---

function parseEntries(content) {
  const entries = [];
  const headerRe = /^## (.+? — .+)$/gm;
  const matches = [...content.matchAll(headerRe)];

  for (let i = 0; i < matches.length; i++) {
    const match = matches[i];
    const start = match.index;
    const end = i + 1 < matches.length ? matches[i + 1].index : content.length;
    const block = content.slice(start, end);

    if (!block.includes('`[ ] PENDING`')) continue;

    const header = match[1];

    const changedSection = block.match(/### What Changed\n([\s\S]*?)(?=###)/);
    const whatChanged = changedSection
      ? changedSection[1].trim().split('\n').filter(l => l.startsWith('-')).map(l => l.slice(2))
      : [];

    const checklistSection = block.match(/### 🤖 Agent asks you to check\n[\s\S]*?\n([\s\S]*?)(?=###)/);
    const items = [];
    if (checklistSection) {
      for (const line of checklistSection[1].trim().split('\n')) {
        const m = line.match(/^- \[ \] \*\*(.+?)\*\* — (.+)$/);
        if (m) items.push({ label: m[1], description: m[2] });
      }
    }

    entries.push({ header, whatChanged, items });
  }

  return entries;
}

// --- Writer ---

function saveFindings(header, findings, verdict) {
  let content = fs.readFileSync(REVIEW_FILE, 'utf8');

  const entryStart = content.indexOf(`## ${header}`);
  if (entryStart === -1) throw new Error(`Entry not found: ${header}`);

  const nextMatch = content.indexOf('\n## ', entryStart + 4);
  const entryEnd = nextMatch === -1 ? content.length : nextMatch;
  let entry = content.slice(entryStart, entryEnd);

  const pick = (cat) => findings.filter(f => f.category === cat).map(f => `- **[${f.itemLabel}]** ${f.description}`).join('\n') || '-';

  const verdictLine = verdict === 'good'
    ? '`[x] Looks good` · `[ ] Has issues` · `[ ] Needs rework`'
    : '`[ ] Looks good` · `[x] Has issues` · `[ ] Needs rework`';

  const today = new Date().toISOString().split('T')[0];

  const newFindings = [
    '### Your Findings',
    '<!-- ✏️ Filled via review-queue UI -->',
    '',
    '**Bugs found:**',
    pick('Bug'),
    '',
    '**Visual / UX issues:**',
    pick('Visual'),
    '',
    '**Suggestions or improvements:**',
    pick('Suggestion'),
    '',
    '**Other notes for the agent:**',
    pick('Other'),
    '',
    `**Agent response:** _Awaiting /review-queue — findings collected ${today}_`,
    '',
    `**Overall verdict:** ${verdictLine}`,
  ].join('\n');

  entry = entry.replace(/### Your Findings[\s\S]*/, newFindings + '\n');

  const newContent = content.slice(0, entryStart) + entry + content.slice(entryEnd);
  fs.writeFileSync(REVIEW_FILE, newContent);
}

// --- Server ---

const app = express();
app.use(express.json());

app.get('/api/entries', (_req, res) => {
  if (!fs.existsSync(REVIEW_FILE)) return res.json([]);
  const entries = parseEntries(fs.readFileSync(REVIEW_FILE, 'utf8'));
  res.json(entries);
});

app.post('/api/save', (req, res) => {
  const { header, findings, verdict } = req.body;
  try {
    saveFindings(header, findings, verdict);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/', (_req, res) => res.send(HTML));

app.listen(PORT, () => {
  const url = `http://localhost:${PORT}`;
  console.log(`review-queue running at ${url}`);
  const open = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open';
  exec(`${open} ${url}`);
});

// --- UI ---

const HTML = /* html */`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Review Queue</title>
<script defer src="https://cdn.jsdelivr.net/npm/alpinejs@3/dist/cdn.min.js"></script>
<style>
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  :root {
    --bg:       #0e1117;
    --surface:  #161b24;
    --surface2: #1c2333;
    --border:   #2a3042;
    --border2:  #333d52;
    --text:     #e2e8f0;
    --text-dim: #8892a4;
    --text-faint: #4a5568;
    --accent:   #2dd4bf;
    --accent2:  #38bdf8;
    --pass:     #22c55e;
    --issue:    #f59e0b;
    --radius:   5px;
  }

  body {
    font-family: system-ui, -apple-system, sans-serif;
    background: var(--bg);
    color: var(--text);
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1.5rem;
  }

  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 8px;
    max-width: 580px;
    width: 100%;
    overflow: hidden;
  }

  .top-strip {
    height: 2px;
    background: linear-gradient(90deg, var(--accent) 0%, var(--accent2) 100%);
  }

  .card-body {
    padding: 1.75rem 1.75rem 1.75rem;
  }

  /* View transition wrapper */
  .view-wrap {
    animation: fadeIn 0.15s ease;
  }
  @keyframes fadeIn {
    from { opacity: 0; transform: translateY(4px); }
    to   { opacity: 1; transform: translateY(0); }
  }

  /* Typography */
  .eyebrow {
    font-family: ui-monospace, 'Cascadia Code', monospace;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--text-dim);
    margin-bottom: 0.4rem;
  }

  .eyebrow .counter {
    color: var(--text-faint);
    margin-left: 0.4rem;
  }

  h2 {
    font-size: 1.1rem;
    font-weight: 600;
    color: var(--text);
    line-height: 1.4;
    margin-bottom: 0.75rem;
    letter-spacing: -0.01em;
  }

  .meta {
    font-family: ui-monospace, monospace;
    font-size: 11px;
    color: var(--text-dim);
    margin-bottom: 1.25rem;
  }

  /* Changed files block */
  .changed {
    background: var(--surface2);
    border: 1px solid var(--border);
    border-left: 2px solid var(--accent);
    border-radius: var(--radius);
    padding: 0.65rem 0.9rem;
    margin-bottom: 1.25rem;
  }

  .changed-label {
    font-family: ui-monospace, monospace;
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--accent);
    margin-bottom: 0.45rem;
  }

  .changed li {
    font-family: ui-monospace, monospace;
    font-size: 11.5px;
    color: var(--text-dim);
    line-height: 1.75;
    list-style: none;
    padding-left: 0;
  }

  .changed li::before {
    content: '+ ';
    color: var(--accent);
    font-weight: 700;
  }

  .item-count {
    font-size: 12px;
    color: var(--text-dim);
    margin-bottom: 1.25rem;
  }

  /* Progress bar */
  .progress-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 0.45rem;
  }

  .progress-label {
    font-family: ui-monospace, monospace;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--text-dim);
  }

  .progress-fraction {
    font-family: ui-monospace, monospace;
    font-size: 10px;
    color: var(--text-faint);
  }

  .progress-track {
    height: 2px;
    background: var(--border);
    border-radius: 2px;
    margin-bottom: 1.5rem;
    overflow: hidden;
  }

  .progress-fill {
    height: 100%;
    background: linear-gradient(90deg, var(--accent) 0%, var(--accent2) 100%);
    border-radius: 2px;
    transition: width 0.35s cubic-bezier(0.4, 0, 0.2, 1);
  }

  /* Item */
  .item-label {
    font-weight: 600;
    font-size: 1rem;
    color: var(--text);
    margin-bottom: 0.4rem;
    letter-spacing: -0.01em;
  }

  .item-desc {
    font-size: 13.5px;
    color: var(--text-dim);
    line-height: 1.6;
    margin-bottom: 1.5rem;
  }

  /* Buttons */
  .btn-row {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
    align-items: center;
  }

  .btn {
    padding: 0.5rem 1rem;
    border-radius: var(--radius);
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    border: 1px solid transparent;
    transition: background 0.12s, border-color 0.12s, color 0.12s;
    line-height: 1;
    white-space: nowrap;
  }

  .btn:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  .btn-primary {
    background: var(--text);
    color: var(--bg);
    border-color: var(--text);
  }
  .btn-primary:hover:not(:disabled) {
    background: var(--accent);
    border-color: var(--accent);
    color: #0b1a1d;
  }

  .btn-secondary {
    background: transparent;
    color: var(--text-dim);
    border-color: var(--border2);
  }
  .btn-secondary:hover {
    border-color: var(--text-dim);
    color: var(--text);
  }

  .btn-pass {
    background: transparent;
    color: var(--pass);
    border-color: #166534;
  }
  .btn-pass:hover {
    background: #052e16;
    border-color: var(--pass);
  }

  .btn-issue {
    background: transparent;
    color: var(--issue);
    border-color: #78350f;
  }
  .btn-issue:hover {
    background: #1c1002;
    border-color: var(--issue);
  }

  /* Form fields */
  .field-label {
    display: block;
    font-family: ui-monospace, monospace;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--text-dim);
    margin-bottom: 0.4rem;
  }

  select, textarea {
    width: 100%;
    padding: 0.5rem 0.7rem;
    background: var(--surface2);
    border: 1px solid var(--border2);
    border-radius: var(--radius);
    font-size: 13px;
    font-family: inherit;
    color: var(--text);
    margin-bottom: 1rem;
    outline: none;
    transition: border-color 0.12s;
    appearance: none;
    -webkit-appearance: none;
  }

  select:focus, textarea:focus {
    border-color: var(--accent);
  }

  textarea {
    resize: vertical;
    min-height: 80px;
    line-height: 1.5;
  }

  select option {
    background: var(--surface2);
  }

  /* Findings list */
  .finding-list {
    margin-bottom: 1.25rem;
  }

  .finding-item {
    background: var(--surface2);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 0.6rem 0.85rem;
    margin-bottom: 0.4rem;
  }

  .finding-top {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 0.3rem;
  }

  .finding-desc {
    font-size: 13px;
    color: var(--text-dim);
    line-height: 1.5;
    margin-bottom: 0.3rem;
  }

  .finding-ref {
    font-family: ui-monospace, monospace;
    font-size: 10px;
    color: var(--text-faint);
  }

  /* Tags */
  .tag {
    display: inline-block;
    font-family: ui-monospace, monospace;
    font-size: 9.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    padding: 0.15rem 0.45rem;
    border-radius: 3px;
    line-height: 1.5;
  }

  .tag-bug        { background: #3b0a0a; color: #f87171; border: 1px solid #5a1a1a; }
  .tag-visual     { background: #2d1a00; color: #fbbf24; border: 1px solid #5a3800; }
  .tag-suggestion { background: #0f0b2e; color: #818cf8; border: 1px solid #1e1b4b; }
  .tag-other      { background: #1a1f2e; color: #94a3b8; border: 1px solid #2d3748; }

  /* Terminal command box */
  .cmd-wrap {
    background: #080c10;
    border: 1px solid #1a2236;
    border-radius: var(--radius);
    padding: 0.75rem 1rem;
    margin: 0.9rem 0 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .cmd-text {
    font-family: ui-monospace, 'Cascadia Code', 'Fira Code', monospace;
    font-size: 13px;
    color: #4ade80;
    text-shadow: 0 0 10px rgba(74, 222, 128, 0.45), 0 0 24px rgba(74, 222, 128, 0.18);
    letter-spacing: 0.02em;
    word-break: break-all;
  }

  .cmd-prompt {
    color: #16a34a;
    text-shadow: none;
    margin-right: 0.15em;
    opacity: 0.7;
  }

  .btn-copy-inline {
    flex-shrink: 0;
    padding: 0.3rem 0.65rem;
    background: #0f1f14;
    border: 1px solid #1e3a24;
    border-radius: 3px;
    font-family: ui-monospace, monospace;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #4ade80;
    cursor: pointer;
    transition: background 0.12s, border-color 0.12s;
  }

  .btn-copy-inline:hover {
    background: #14291a;
    border-color: #4ade80;
  }

  .btn-copy-inline.copied {
    color: var(--accent);
    border-color: var(--accent);
  }

  /* Divider */
  .divider {
    border: none;
    border-top: 1px solid var(--border);
    margin: 1.25rem 0;
  }

  /* Empty / saved states */
  .state-icon {
    font-size: 1.1rem;
    margin-bottom: 0.6rem;
    color: var(--text-dim);
    letter-spacing: 0.1em;
  }

  .empty-state {
    text-align: center;
    padding: 2.25rem 1rem;
  }

  .empty-state .state-title {
    font-weight: 600;
    font-size: 0.95rem;
    color: var(--text);
    margin-bottom: 0.3rem;
  }

  .empty-state .state-sub {
    font-size: 12.5px;
    color: var(--text-dim);
  }

  /* Loading pulse */
  .loading-dots {
    display: inline-flex;
    gap: 4px;
    align-items: center;
  }

  .loading-dots span {
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: var(--text-faint);
    animation: pulse 1.2s ease-in-out infinite;
  }

  .loading-dots span:nth-child(2) { animation-delay: 0.2s; }
  .loading-dots span:nth-child(3) { animation-delay: 0.4s; }

  @keyframes pulse {
    0%, 80%, 100% { transform: scale(0.7); opacity: 0.4; }
    40%            { transform: scale(1);   opacity: 1; }
  }

  /* Inline helper text */
  .helper {
    font-size: 11.5px;
    color: var(--text-faint);
    margin-bottom: 0.35rem;
  }

  /* Summary heading line */
  .summary-count {
    font-family: ui-monospace, monospace;
    font-size: 11px;
    color: var(--text-dim);
    margin-bottom: 1.1rem;
  }

  .summary-count .ok   { color: var(--pass); }
  .summary-count .warn { color: var(--issue); }
</style>
</head>
<body>
<div class="card" x-data="app()" x-init="init()">
  <div class="top-strip"></div>
  <div class="card-body">

    <!-- Loading -->
    <template x-if="view === 'loading'">
      <div class="view-wrap empty-state">
        <div class="loading-dots">
          <span></span><span></span><span></span>
        </div>
      </div>
    </template>

    <!-- No entries -->
    <template x-if="view === 'empty'">
      <div class="view-wrap empty-state">
        <div class="state-icon">✦</div>
        <div class="state-title">Queue is clear</div>
        <div class="state-sub">TO_BE_REVIEWED.md has no PENDING entries.</div>
      </div>
    </template>

    <!-- Entry intro -->
    <template x-if="view === 'intro'">
      <div class="view-wrap">
        <div class="eyebrow">
          Review Queue
          <span class="counter" x-text="(entryIdx + 1) + ' / ' + entries.length"></span>
        </div>
        <h2 x-text="entry.header"></h2>

        <template x-if="entry.whatChanged.length > 0">
          <div class="changed">
            <div class="changed-label">What Changed</div>
            <ul>
              <template x-for="line in entry.whatChanged" :key="line">
                <li x-text="line"></li>
              </template>
            </ul>
          </div>
        </template>

        <p class="item-count" x-text="entry.items.length + ' items to verify in the running app'"></p>

        <div class="btn-row">
          <button class="btn btn-primary" @click="startReview()">Start reviewing →</button>
        </div>
      </div>
    </template>

    <!-- Item -->
    <template x-if="view === 'item'">
      <div class="view-wrap">
        <div class="progress-header">
          <span class="progress-label">Checklist</span>
          <span class="progress-fraction" x-text="(itemIdx + 1) + ' / ' + entry.items.length"></span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" :style="'width:' + (itemIdx / entry.items.length * 100) + '%'"></div>
        </div>
        <div class="item-label" x-text="item.label"></div>
        <div class="item-desc" x-text="item.description"></div>
        <div class="btn-row">
          <button class="btn btn-pass" @click="pass()">&#x2713; Working properly</button>
          <button class="btn btn-issue" @click="openForm()">&#x26a0; Has issues</button>
        </div>
      </div>
    </template>

    <!-- Issue form -->
    <template x-if="view === 'form'">
      <div class="view-wrap">
        <div class="eyebrow">Report issue</div>
        <p class="meta" x-text="item.label"></p>

        <label class="field-label">Category</label>
        <select x-model="form.category">
          <option value="Bug">Bug</option>
          <option value="Visual">Visual / UX</option>
          <option value="Suggestion">Suggestion</option>
          <option value="Other">Other</option>
        </select>

        <label class="field-label">Description</label>
        <textarea x-model="form.description" placeholder="What did you observe? What should it do instead?" rows="4"></textarea>

        <div class="btn-row">
          <button class="btn btn-primary" :disabled="!form.description.trim()" @click="addFinding()">Add &amp; continue →</button>
          <button class="btn btn-secondary" @click="view = 'item'">Cancel</button>
        </div>
      </div>
    </template>

    <!-- Summary -->
    <template x-if="view === 'summary'">
      <div class="view-wrap">
        <div class="eyebrow">Summary</div>
        <h2 x-text="findings.length === 0 ? 'All items passing' : findings.length + (findings.length === 1 ? ' issue found' : ' issues found')"></h2>
        <div class="summary-count">
          <span x-show="findings.length === 0" class="ok">&#x2713; Ready to ship</span>
          <span x-show="findings.length > 0" class="warn">&#x26a0; Review needed</span>
          &nbsp;&mdash;&nbsp;<span x-text="entry.header"></span>
        </div>

        <template x-if="findings.length > 0">
          <div class="finding-list">
            <template x-for="f in findings" :key="f.itemLabel + f.description">
              <div class="finding-item">
                <div class="finding-top">
                  <span class="tag" :class="'tag-' + f.category.toLowerCase()" x-text="f.category"></span>
                  <span class="finding-ref" x-text="f.itemLabel"></span>
                </div>
                <div class="finding-desc" x-text="f.description"></div>
              </div>
            </template>
          </div>
        </template>

        <div class="btn-row">
          <button class="btn btn-primary" @click="save()">Save to markdown</button>
        </div>

        <hr class="divider">

        <p class="helper">Run in Claude Code to action these findings:</p>
        <div class="cmd-wrap">
          <div class="cmd-text"><span class="cmd-prompt">&#x25b6;</span> /review-queue</div>
          <button class="btn-copy-inline" :class="{ copied: copied }" @click="copy('/review-queue')" x-text="copied ? 'Copied!' : 'Copy'"></button>
        </div>
      </div>
    </template>

    <!-- Saved -->
    <template x-if="view === 'saved'">
      <div class="view-wrap">
        <div class="eyebrow">Done</div>
        <h2>Findings saved</h2>
        <p class="meta" style="margin-bottom:1rem">TO_BE_REVIEWED.md updated. Run the command below in Claude Code to generate a fix plan.</p>

        <div class="cmd-wrap">
          <div class="cmd-text"><span class="cmd-prompt">&#x25b6;</span> /review-queue</div>
          <button class="btn-copy-inline" :class="{ copied: copied }" @click="copy('/review-queue')" x-text="copied ? 'Copied!' : 'Copy'"></button>
        </div>

        <div class="btn-row" style="margin-top:1.25rem">
          <template x-if="entryIdx + 1 < entries.length">
            <button class="btn btn-primary" @click="nextEntry()">Next entry →</button>
          </template>
          <template x-if="entryIdx + 1 >= entries.length">
            <button class="btn btn-secondary" @click="window.close()">Close</button>
          </template>
        </div>
      </div>
    </template>

  </div>
</div>

<script>
function app() {
  return {
    view: 'loading',
    entries: [],
    entryIdx: 0,
    itemIdx: 0,
    findings: [],
    form: { category: 'Bug', description: '' },
    copied: false,

    get entry() { return this.entries[this.entryIdx]; },
    get item() { return this.entry?.items[this.itemIdx]; },

    async init() {
      const res = await fetch('/api/entries');
      this.entries = await res.json();
      this.view = this.entries.length > 0 ? 'intro' : 'empty';
    },

    startReview() {
      this.itemIdx = 0;
      this.findings = [];
      this.view = 'item';
    },

    pass() { this.advance(); },

    openForm() {
      this.form = { category: 'Bug', description: '' };
      this.view = 'form';
    },

    addFinding() {
      this.findings.push({ itemLabel: this.item.label, ...this.form });
      this.advance();
    },

    advance() {
      if (this.itemIdx + 1 < this.entry.items.length) {
        this.itemIdx++;
        this.view = 'item';
      } else {
        this.view = 'summary';
      }
    },

    async save() {
      await fetch('/api/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          header: this.entry.header,
          findings: this.findings,
          verdict: this.findings.length > 0 ? 'issues' : 'good',
        }),
      });
      this.view = 'saved';
    },

    nextEntry() {
      this.entryIdx++;
      this.itemIdx = 0;
      this.findings = [];
      this.view = 'intro';
    },

    copy(text) {
      navigator.clipboard.writeText(text).catch(() => {});
      this.copied = true;
      setTimeout(() => { this.copied = false; }, 1800);
    },
  };
}
</script>
</html>`;

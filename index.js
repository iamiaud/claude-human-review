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
  body { font-family: system-ui, sans-serif; background: #f5f5f5; color: #111; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 1.5rem; }
  .card { background: #fff; border: 1px solid #e0e0e0; border-radius: 10px; max-width: 640px; width: 100%; overflow: hidden; }
  .top-strip { height: 3px; background: linear-gradient(90deg, #0fa, #0af); }
  .card-body { padding: 2rem; }
  h1 { font-size: 1rem; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; color: #555; margin-bottom: .25rem; }
  h2 { font-size: 1.25rem; font-weight: 700; margin-bottom: .75rem; }
  .meta { font-family: monospace; font-size: .8rem; color: #888; margin-bottom: 1.5rem; }
  .changed { background: #f9f9f9; border: 1px solid #eee; border-radius: 6px; padding: .75rem 1rem; margin-bottom: 1.5rem; }
  .changed li { font-family: monospace; font-size: .8rem; color: #444; line-height: 1.7; list-style: disc; margin-left: 1rem; }
  .progress { font-size: .8rem; color: #888; margin-bottom: .5rem; }
  .progress-bar { height: 3px; background: #eee; border-radius: 2px; margin-bottom: 1.5rem; }
  .progress-fill { height: 100%; background: #0af; border-radius: 2px; transition: width .3s; }
  .item-label { font-weight: 700; font-size: 1rem; margin-bottom: .4rem; }
  .item-desc { color: #444; font-size: .9rem; line-height: 1.5; margin-bottom: 1.75rem; }
  .btn-row { display: flex; gap: .75rem; flex-wrap: wrap; }
  .btn { padding: .6rem 1.25rem; border-radius: 6px; font-size: .9rem; font-weight: 600; cursor: pointer; border: none; transition: opacity .15s; }
  .btn:hover { opacity: .85; }
  .btn-pass { background: #22c55e; color: #fff; }
  .btn-issue { background: #f59e0b; color: #fff; }
  .btn-primary { background: #111; color: #fff; }
  .btn-secondary { background: #eee; color: #111; }
  .btn-copy { background: #6366f1; color: #fff; font-family: monospace; font-size: .85rem; }
  label { display: block; font-size: .85rem; font-weight: 600; margin-bottom: .4rem; color: #555; }
  select, textarea { width: 100%; padding: .55rem .75rem; border: 1px solid #ddd; border-radius: 6px; font-size: .9rem; font-family: inherit; margin-bottom: 1rem; }
  textarea { resize: vertical; min-height: 80px; }
  .finding-list { margin-bottom: 1.5rem; }
  .finding-item { background: #f9f9f9; border: 1px solid #eee; border-radius: 6px; padding: .65rem .9rem; margin-bottom: .5rem; font-size: .85rem; }
  .finding-cat { font-weight: 700; font-size: .75rem; text-transform: uppercase; letter-spacing: .05em; color: #888; margin-bottom: .1rem; }
  .finding-ref { font-family: monospace; font-size: .75rem; color: #aaa; }
  .command-box { background: #111; color: #0fa; font-family: monospace; font-size: .9rem; padding: .75rem 1rem; border-radius: 6px; margin: 1rem 0; word-break: break-all; }
  .empty-state { text-align: center; padding: 2.5rem 1rem; color: #888; }
  .tag { display: inline-block; font-size: .7rem; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; padding: .15rem .5rem; border-radius: 4px; margin-right: .35rem; }
  .tag-bug { background: #fee2e2; color: #b91c1c; }
  .tag-visual { background: #fef3c7; color: #92400e; }
  .tag-suggestion { background: #e0e7ff; color: #3730a3; }
  .tag-other { background: #f3f4f6; color: #374151; }
</style>
</head>
<body>
<div class="card" x-data="app()" x-init="init()">
  <div class="top-strip"></div>
  <div class="card-body">

    <!-- Loading -->
    <template x-if="view === 'loading'">
      <p class="meta">Loading entries…</p>
    </template>

    <!-- No entries -->
    <template x-if="view === 'empty'">
      <div class="empty-state">
        <p style="font-size:1.5rem;margin-bottom:.5rem">✅</p>
        <p style="font-weight:700;margin-bottom:.25rem">No pending reviews</p>
        <p style="font-size:.85rem">TO_BE_REVIEWED.md has no PENDING entries.</p>
      </div>
    </template>

    <!-- Entry intro -->
    <template x-if="view === 'intro'">
      <div>
        <h1>Review Queue <span x-text="entryIdx + 1 + ' / ' + entries.length"></span></h1>
        <h2 x-text="entry.header"></h2>
        <template x-if="entry.whatChanged.length > 0">
          <div class="changed">
            <ul>
              <template x-for="line in entry.whatChanged" :key="line">
                <li x-text="line"></li>
              </template>
            </ul>
          </div>
        </template>
        <p style="color:#555;font-size:.9rem;margin-bottom:1.5rem"
           x-text="entry.items.length + ' items to check in the running app.'"></p>
        <div class="btn-row">
          <button class="btn btn-primary" @click="startReview()">Start reviewing →</button>
        </div>
      </div>
    </template>

    <!-- Item -->
    <template x-if="view === 'item'">
      <div>
        <div class="progress" x-text="'Item ' + (itemIdx + 1) + ' of ' + entry.items.length"></div>
        <div class="progress-bar"><div class="progress-fill" :style="'width:' + ((itemIdx) / entry.items.length * 100) + '%'"></div></div>
        <div class="item-label" x-text="item.label"></div>
        <div class="item-desc" x-text="item.description"></div>
        <div class="btn-row">
          <button class="btn btn-pass" @click="pass()">✓ Working properly</button>
          <button class="btn btn-issue" @click="openForm()">⚠ Has issues</button>
        </div>
      </div>
    </template>

    <!-- Issue form -->
    <template x-if="view === 'form'">
      <div>
        <h1>Report issue</h1>
        <p class="meta" x-text="item.label"></p>

        <label>Category</label>
        <select x-model="form.category">
          <option value="Bug">Bug</option>
          <option value="Visual">Visual / UX</option>
          <option value="Suggestion">Suggestion</option>
          <option value="Other">Other</option>
        </select>

        <label>Description</label>
        <textarea x-model="form.description" placeholder="What did you observe? What should it do instead?" rows="4"></textarea>

        <div class="btn-row">
          <button class="btn btn-primary" :disabled="!form.description.trim()" @click="addFinding()">Add &amp; continue →</button>
          <button class="btn btn-secondary" @click="view = 'item'">Cancel</button>
        </div>
      </div>
    </template>

    <!-- Summary -->
    <template x-if="view === 'summary'">
      <div>
        <h1>Summary</h1>
        <h2 x-text="findings.length === 0 ? 'All items passing ✓' : findings.length + ' issue(s) found'"></h2>
        <p class="meta" x-text="entry.header" style="margin-bottom:1.25rem"></p>

        <template x-if="findings.length > 0">
          <div class="finding-list">
            <template x-for="f in findings" :key="f.itemLabel + f.description">
              <div class="finding-item">
                <div class="finding-cat">
                  <span class="tag" :class="'tag-' + f.category.toLowerCase()" x-text="f.category"></span>
                </div>
                <div x-text="f.description" style="margin:.2rem 0"></div>
                <div class="finding-ref" x-text="'re: ' + f.itemLabel"></div>
              </div>
            </template>
          </div>
        </template>

        <div class="btn-row" style="margin-bottom:1.5rem">
          <button class="btn btn-primary" @click="save()">Save to markdown</button>
        </div>

        <p style="font-size:.8rem;color:#888;margin-bottom:.35rem">Then run in Claude to fix issues:</p>
        <div class="command-box">/review-queue</div>
        <button class="btn btn-copy" @click="copy('/review-queue')">Copy command</button>
      </div>
    </template>

    <!-- Saved -->
    <template x-if="view === 'saved'">
      <div>
        <p style="font-size:1.5rem;margin-bottom:.5rem">✅</p>
        <h2>Findings saved</h2>
        <p style="color:#555;font-size:.9rem;margin:.75rem 0 1.5rem">TO_BE_REVIEWED.md updated. Run <code>/review-queue</code> in Claude to create a fix plan.</p>
        <div class="command-box">/review-queue</div>
        <div class="btn-row" style="margin-top:1rem">
          <button class="btn btn-copy" @click="copy('/review-queue')">Copy command</button>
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
    },
  };
}
</script>
</html>`;

#!/usr/bin/env node

const express = require('express');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { exec } = require('child_process');

const PORT = parseInt(process.env.REVIEW_PORT || '7331', 10);
const REGISTRY = path.join(os.homedir(), '.review-queue-projects.json');

// ── Registry ──────────────────────────────────────────────────────────────────

function readRegistry() {
  try { return JSON.parse(fs.readFileSync(REGISTRY, 'utf8')); } catch { return []; }
}

function writeRegistry(projects) {
  fs.writeFileSync(REGISTRY, JSON.stringify(projects, null, 2));
}

function slugify(filePath) {
  return path.basename(path.dirname(path.resolve(filePath)))
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';
}

function addToRegistry(filePath) {
  const projects = readRegistry();
  const abs = path.resolve(filePath);
  const existing = projects.find(p => p.path === abs);
  if (existing) return existing.slug;
  const baseSlug = slugify(abs);
  let slug = baseSlug, i = 2;
  while (projects.find(p => p.slug === slug)) slug = `${baseSlug}-${i++}`;
  const name = path.basename(path.dirname(abs));
  projects.unshift({ name, slug, path: abs, added: new Date().toISOString() });
  writeRegistry(projects);
  return slug;
}

function getSlugForPath(filePath) {
  const abs = path.resolve(filePath);
  return readRegistry().find(p => p.path === abs)?.slug || null;
}

// ── Parser ────────────────────────────────────────────────────────────────────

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
    const appUrlMatch = block.match(/^App URL:\s*(.+)$/m);
    const appUrl = appUrlMatch ? appUrlMatch[1].trim() : null;
    entries.push({ header, whatChanged, items, appUrl });
  }
  return entries;
}

// ── Writer ────────────────────────────────────────────────────────────────────

function saveFindings(filePath, header, findings, verdict) {
  let content = fs.readFileSync(filePath, 'utf8');
  const entryStart = content.indexOf(`## ${header}`);
  if (entryStart === -1) throw new Error(`Entry not found: ${header}`);
  const nextMatch = content.indexOf('\n## ', entryStart + 4);
  const entryEnd = nextMatch === -1 ? content.length : nextMatch;

  if (verdict === 'good') {
    const before = content.slice(0, entryStart).trimEnd();
    const after = content.slice(entryEnd);
    const newContent = before ? before + '\n' + after : after.trimStart();
    fs.writeFileSync(filePath, newContent);
    return;
  }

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
  fs.writeFileSync(filePath, content.slice(0, entryStart) + entry + content.slice(entryEnd));
}

// ── Click inspector ───────────────────────────────────────────────────────────

const INSPECTOR_SCRIPT = `<script>
(function() {
  let active = false;
  const hl = Object.assign(document.createElement('div'), {style:
    'position:fixed;pointer-events:none;border:2px solid #2dd4bf;' +
    'background:rgba(45,212,191,0.06);z-index:99999;display:none;' +
    'border-radius:3px;transition:top .08s,left .08s,width .08s,height .08s'
  });
  document.body.appendChild(hl);
  window.addEventListener('message', e => {
    if (e.data?.type === 'rq-inspector-toggle') {
      active = e.data.active;
      if (!active) hl.style.display = 'none';
    }
  });
  function getReactComponent(el) {
    let node = el;
    while (node) {
      const key = Object.keys(node).find(k => k.startsWith('__reactFiber'));
      if (key) {
        let fiber = node[key];
        while (fiber) {
          const name = fiber.type?.displayName || fiber.type?.name;
          if (name && /^[A-Z]/.test(name)) return name;
          fiber = fiber.return;
        }
      }
      node = node.parentElement;
    }
    return null;
  }
  document.addEventListener('mouseover', e => {
    if (!active) return;
    const r = e.target.getBoundingClientRect();
    Object.assign(hl.style, {display:'block',
      top:r.top+'px',left:r.left+'px',width:r.width+'px',height:r.height+'px'});
  }, true);
  document.addEventListener('mouseout', () => {
    if (!active) return;
    hl.style.display = 'none';
  }, true);
  document.addEventListener('click', e => {
    if (!active) return;
    e.preventDefault(); e.stopPropagation();
    const el = e.target;
    const component = getReactComponent(el);
    const html = el.outerHTML.length > 2000
      ? el.outerHTML.slice(0, 2000) + '\\n<!-- truncated -->'
      : el.outerHTML;
    window.parent.postMessage({type:'rq-inspect', component, html}, '*');
  }, true);
})();
<\/script>`;

// ── Helpers ───────────────────────────────────────────────────────────────────

function openBrowser(url) {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open';
  exec(`${cmd} ${url}`);
}

function pingRegister(filePath) {
  return new Promise(resolve => {
    const body = JSON.stringify({ path: filePath });
    const req = http.request({
      hostname: 'localhost', port: PORT, path: '/api/register', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
    }, res => {
      let data = '';
      res.on('data', d => data += d);
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch { resolve(null); } });
    });
    req.on('error', () => resolve(null));
    req.setTimeout(800, () => { req.destroy(); resolve(null); });
    req.write(body); req.end();
  });
}

// ── Server ────────────────────────────────────────────────────────────────────

function startServer(targetSlug) {
  const app = express();
  app.use(express.json());

  app.post('/api/register', (req, res) => {
    const { path: p } = req.body;
    if (!p) return res.status(400).json({ error: 'missing path' });
    const slug = addToRegistry(p);
    res.json({ ok: true, slug });
  });

  app.get('/api/projects', (_req, res) => res.json(readRegistry()));

  app.get('/api/projects/:slug/entries', (req, res) => {
    const proj = readRegistry().find(p => p.slug === req.params.slug);
    if (!proj) return res.status(404).json({ error: 'Project not found' });
    if (!fs.existsSync(proj.path)) return res.json([]);
    res.json(parseEntries(fs.readFileSync(proj.path, 'utf8')));
  });

  app.post('/api/projects/:slug/save', (req, res) => {
    const proj = readRegistry().find(p => p.slug === req.params.slug);
    if (!proj) return res.status(404).json({ error: 'Project not found' });
    const { header, findings, verdict } = req.body;
    try { saveFindings(proj.path, header, findings, verdict); res.json({ ok: true }); }
    catch (e) { res.status(500).json({ error: e.message }); }
  });

  app.get('/proxy', async (req, res) => {
    const { url } = req.query;
    if (!url) return res.status(400).send('Missing url');
    try {
      const r = await fetch(url);
      const ct = r.headers.get('content-type') || '';
      if (ct.includes('text/html')) {
        let html = await r.text();
        // Inject <base> so relative asset/API paths resolve to the original origin
        const origin = new URL(url).origin;
        const baseTag = `<base href="${origin}/">`;
        html = html.includes('<head>')
          ? html.replace('<head>', `<head>${baseTag}`)
          : html.replace('<html', `<head>${baseTag}</head><html`);
        html = html.includes('</body>')
          ? html.replace('</body>', INSPECTOR_SCRIPT + '</body>')
          : html + INSPECTOR_SCRIPT;
        res.setHeader('Content-Type', 'text/html').send(html);
      } else {
        res.setHeader('Content-Type', ct);
        res.send(Buffer.from(await r.arrayBuffer()));
      }
    } catch(e) { res.status(502).send('Proxy error: ' + e.message); }
  });

  app.get('/projects/:slug', (_req, res) => res.send(HTML));
  app.get('/', (_req, res) => res.send(HTML));

  app.listen(PORT, () => {
    console.log(`review-queue running at http://localhost:${PORT}`);
    const projects = readRegistry();
    let target;
    if (targetSlug) {
      target = `http://localhost:${PORT}/projects/${targetSlug}`;
    } else if (projects.length === 1) {
      target = `http://localhost:${PORT}/projects/${projects[0].slug}`;
    } else {
      target = `http://localhost:${PORT}`;
    }
    openBrowser(target);
  });
}

// ── Install ───────────────────────────────────────────────────────────────────

function runInstall() {
  const hooksDir = path.join(os.homedir(), '.claude', 'hooks');
  const hookPath = path.join(hooksDir, 'session-review-stop.sh');
  const settingsPath = path.join(os.homedir(), '.claude', 'settings.json');
  const scriptPath = path.resolve(__filename);

  fs.mkdirSync(hooksDir, { recursive: true });

  const hookScript = `#!/usr/bin/env bash
# review-queue Stop hook — auto-generated by: npx review-queue install
ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
HEAD=$(git rev-parse HEAD 2>/dev/null) || exit 0
[ -z "$HEAD" ] && exit 0
GIT_DIR=$(git rev-parse --git-dir 2>/dev/null) || exit 0
HASH_FILE="$GIT_DIR/claude-review-commit"
[ -f "$HASH_FILE" ] && [ "$(cat "$HASH_FILE")" = "$HEAD" ] && exit 0
LAST_HASH=$(cat "$HASH_FILE" 2>/dev/null || echo "")
TOUCHED=$(git diff --name-only "\${LAST_HASH:-HEAD~1}" "$HEAD" 2>/dev/null)
if [ "$(printf '%s' "$TOUCHED" | grep -v '^TO_BE_REVIEWED\\.md$')" = "" ]; then
  printf '%s' "$HEAD" > "$HASH_FILE"
  exit 0
fi
printf '%s' "$HEAD" > "$HASH_FILE"
if [ -n "$LAST_HASH" ]; then RANGE="$LAST_HASH..$HEAD"; else RANGE="HEAD~1..HEAD"; fi
REVIEW_FILE="$ROOT/TO_BE_REVIEWED.md"
node "${scriptPath}" --register "$REVIEW_FILE" &
RANGE="$RANGE" \\
REFERENCE_PATH="$HOME/.claude/skills/review-queue/REFERENCE.md" \\
REVIEW_FILE="$REVIEW_FILE" \\
python3 - <<'PYEOF'
import json, os
r = os.environ
reason = (
    f"New commits ({r['RANGE']}). Write a TO_BE_REVIEWED entry now:\\n\\n"
    f"1. git log {r['RANGE']} --oneline && git diff {r['RANGE']}\\n"
    f"2. Format: read {r['REFERENCE_PATH']}\\n"
    f"3. Prepend the entry to {r['REVIEW_FILE']} after the 4-line header (create with header if absent)\\n\\n"
    '"🤖 Agent asks you to check": human eyes in the running app only — '
    "UI rendering, interactions, edge-case behaviour. Nothing derivable from reading code.\\n"
    "If changes affect a web UI, add 'App URL: http://localhost:PORT' on its own line after the status line — "
    "the review-queue UI will open it in an embedded iframe.\\n"
    "Do not explain. Write the entry. The review-queue server is starting in the background at http://localhost:7331."
)
print(json.dumps({"decision": "block", "reason": reason}))
PYEOF
`;

  fs.writeFileSync(hookPath, hookScript);
  fs.chmodSync(hookPath, 0o755);

  let settings = {};
  try { settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8')); } catch {}
  if (!settings.hooks) settings.hooks = {};
  if (!settings.hooks.Stop) settings.hooks.Stop = [];
  const already = settings.hooks.Stop.some(h => h.command === hookPath);
  if (!already) settings.hooks.Stop.unshift({ type: 'command', command: hookPath, timeout: 10 });
  fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2));

  console.log('✓ Hook written to', hookPath);
  console.log('✓ Patched', settingsPath);
  console.log('\nreview-queue is installed. Start a Claude Code session in any git repo to begin.');
  console.log('You can also register a project manually:');
  console.log(`  node ${scriptPath} --register /path/to/TO_BE_REVIEWED.md`);
}

// ── Entry point ───────────────────────────────────────────────────────────────

const args = process.argv.slice(2);

if (args[0] === 'install') {
  runInstall();
} else if (args[0] === '--register' && args[1]) {
  const filePath = path.resolve(args[1]);
  pingRegister(filePath).then(result => {
    if (result) {
      // Daemon already running — it registered the project
      openBrowser(`http://localhost:${PORT}/projects/${result.slug}`);
    } else {
      // Start daemon, passing the path to register on boot
      const slug = addToRegistry(filePath);
      startServer(slug);
    }
  });
} else {
  startServer(null);
}

// ── HTML ──────────────────────────────────────────────────────────────────────

const HTML = String.raw`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Review Queue</title>
<script>
  if (localStorage.getItem('rq-theme') === 'light') document.documentElement.classList.add('light');
</script>
<script defer src="https://cdn.jsdelivr.net/npm/alpinejs@3/dist/cdn.min.js"></script>
<style>
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  :root {
    --bg:          #020408;
    --surface:     #0a0f18;
    --surface2:    #111827;
    --border:      #1e2d45;
    --border2:     #2d4263;
    --text:        #f8fafc;
    --text-dim:    #a0aec0;
    --text-faint:  #4a6080;
    --accent:      #2dd4bf;
    --accent2:     #38bdf8;
    --pass:        #4ade80;
    --issue:       #fbbf24;
    --radius:      5px;
  }

  html.light {
    --bg:          #f0f4f8;
    --surface:     #ffffff;
    --surface2:    #e8edf5;
    --border:      #b0bdd0;
    --border2:     #7a93b0;
    --text:        #0a0f18;
    --text-dim:    #374151;
    --text-faint:  #8896a8;
    --accent:      #0d9488;
    --accent2:     #0284c7;
    --pass:        #15803d;
    --issue:       #b45309;
    --radius:      5px;
  }

  html.light .top-strip { background: linear-gradient(90deg, #0d9488 0%, #0284c7 100%); }
  html.light .cmd-wrap { background: #0f172a; border-color: #1e293b; }

  html, body { height: 100%; overflow: hidden; }
  body {
    font-family: system-ui, -apple-system, sans-serif;
    background: var(--bg); color: var(--text);
    display: flex; flex-direction: column;
  }

  .top-strip {
    height: 2px; flex-shrink: 0;
    background: linear-gradient(90deg, var(--accent) 0%, var(--accent2) 100%);
  }

  .shell { display: flex; flex: 1; min-height: 0; overflow: hidden; }

  /* ── Sidebar ── */
  .sidebar {
    width: 280px; flex-shrink: 0;
    background: var(--surface); border-right: 1px solid var(--border);
    display: flex; flex-direction: column; overflow: hidden;
  }

  /* Project switcher */
  .proj-switcher {
    flex-shrink: 0;
    padding: 0.55rem 1rem 0.5rem;
    border-bottom: 1px solid var(--border);
  }

  .proj-switcher-label {
    font-family: ui-monospace, monospace;
    font-size: 9px; font-weight: 700; letter-spacing: 0.14em;
    text-transform: uppercase; color: var(--text-faint);
    margin-bottom: 0.3rem;
  }

  .proj-item {
    display: flex; align-items: center; gap: 0.4rem;
    font-size: 12px; color: var(--text-dim);
    text-decoration: none; padding: 0.2rem 0.4rem;
    border-radius: 3px; border-left: 2px solid transparent;
    transition: color 0.1s, background 0.1s;
  }
  .proj-item:hover { color: var(--text); background: var(--surface2); }
  .proj-item.active { color: var(--accent); border-left-color: var(--accent); background: rgba(45,212,191,0.06); }

  .proj-dot {
    width: 5px; height: 5px; border-radius: 50%;
    background: var(--text-faint); flex-shrink: 0;
  }
  .proj-item.active .proj-dot { background: var(--accent); }

  .sidebar-header {
    padding: 1rem 1rem 0.85rem;
    border-bottom: 1px solid var(--border); flex-shrink: 0;
  }

  .sidebar-eyebrow {
    font-family: ui-monospace, monospace;
    font-size: 9px; font-weight: 700; letter-spacing: 0.14em;
    text-transform: uppercase; color: var(--text-faint); margin-bottom: 0.3rem;
  }

  .sidebar-entry-title {
    font-size: 12.5px; font-weight: 600;
    color: var(--text); line-height: 1.4; word-break: break-word;
  }

  .sidebar-items { flex: 1; overflow-y: auto; padding: 0.4rem 0; }
  .sidebar-items::-webkit-scrollbar { width: 4px; }
  .sidebar-items::-webkit-scrollbar-track { background: transparent; }
  .sidebar-items::-webkit-scrollbar-thumb { background: var(--border2); border-radius: 2px; }

  .sidebar-item {
    display: flex; align-items: flex-start; gap: 0.5rem;
    padding: 0.45rem 1rem; cursor: pointer;
    border-left: 2px solid transparent;
    transition: background 0.1s, border-color 0.1s;
  }
  .sidebar-item:hover { background: var(--surface2); }
  .sidebar-item.active { background: var(--surface2); border-left-color: var(--accent); }

  .sidebar-item-icon {
    font-family: ui-monospace, monospace; font-size: 11px;
    flex-shrink: 0; margin-top: 1px; width: 14px; text-align: center; line-height: 1.45;
  }
  .sidebar-item-icon.s-pending { color: var(--text-faint); }
  .sidebar-item-icon.s-pass    { color: var(--pass); }
  .sidebar-item-icon.s-issue   { color: var(--issue); }

  .sidebar-item-label { font-size: 12px; color: var(--text-dim); line-height: 1.45; word-break: break-word; }
  .sidebar-item.active .sidebar-item-label { color: var(--text); }

  .sidebar-changed { flex-shrink: 0; border-top: 1px solid var(--border); }
  .sidebar-changed-toggle {
    display: flex; align-items: center; justify-content: space-between;
    padding: 0.55rem 1rem; cursor: pointer; user-select: none; transition: background 0.1s;
  }
  .sidebar-changed-toggle:hover { background: var(--surface2); }
  .sidebar-changed-label {
    font-family: ui-monospace, monospace; font-size: 9px; font-weight: 700;
    letter-spacing: 0.12em; text-transform: uppercase; color: var(--accent);
  }
  .sidebar-changed-chevron { font-size: 8px; color: var(--text-faint); transition: transform 0.15s; }
  .sidebar-changed-chevron.open { transform: rotate(180deg); }
  .sidebar-changed-body { padding: 0 1rem 0.7rem; }
  .sidebar-changed-body li {
    font-family: ui-monospace, monospace; font-size: 11px;
    color: var(--text-dim); line-height: 1.7; list-style: none;
  }
  .sidebar-changed-body li::before { content: '+ '; color: var(--accent); font-weight: 700; }

  .sidebar-done-row { flex-shrink: 0; padding: 0.7rem 1rem; border-top: 1px solid var(--border); }

  /* ── Main panel ── */
  .main { flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: hidden; }
  .main-scroll { flex: 1; overflow-y: auto; padding: 1.75rem 2rem 2.5rem; }
  .main-scroll::-webkit-scrollbar { width: 5px; }
  .main-scroll::-webkit-scrollbar-track { background: transparent; }
  .main-scroll::-webkit-scrollbar-thumb { background: var(--border2); border-radius: 2px; }

  .overlay-panel {
    flex: 1; display: flex; flex-direction: column;
    justify-content: center; align-items: center;
    padding: 2.5rem; text-align: center; animation: fadeIn 0.12s ease;
  }

  .intro-panel { max-width: 540px; width: 100%; text-align: left; }

  .view-wrap { animation: fadeIn 0.12s ease; }
  @keyframes fadeIn {
    from { opacity: 0; transform: translateY(3px); }
    to   { opacity: 1; transform: translateY(0); }
  }

  /* ── Typography ── */
  .eyebrow {
    font-family: ui-monospace, monospace; font-size: 9px; font-weight: 700;
    letter-spacing: 0.14em; text-transform: uppercase; color: var(--text-faint); margin-bottom: 0.5rem;
  }
  h2 { font-size: 1.1rem; font-weight: 600; color: var(--text); line-height: 1.4; margin-bottom: 0.6rem; letter-spacing: -0.01em; }
  .item-title { font-size: 1.15rem; font-weight: 700; color: var(--text); line-height: 1.35; margin-bottom: 1.5rem; letter-spacing: -0.02em; }
  .section-label {
    font-family: ui-monospace, monospace; font-size: 9px; font-weight: 700;
    letter-spacing: 0.14em; text-transform: uppercase; color: var(--text-faint); margin-bottom: 0.5rem;
  }
  .section-text { font-size: 13.5px; color: var(--text-dim); line-height: 1.65; margin-bottom: 1.5rem; }
  .meta { font-family: ui-monospace, monospace; font-size: 11px; color: var(--text-dim); margin-bottom: 1rem; }
  .divider { border: none; border-top: 1px solid var(--border); margin: 1.5rem 0; }

  /* ── Project cards (/ view) ── */
  .proj-card {
    display: block; text-decoration: none;
    background: var(--surface2); border: 1px solid var(--border);
    border-radius: var(--radius); padding: 0.75rem 1rem;
    margin-bottom: 0.5rem; transition: border-color 0.12s, background 0.12s;
  }
  .proj-card:hover { border-color: var(--accent); background: rgba(45,212,191,0.05); }
  .proj-card-name { display: block; font-size: 13.5px; font-weight: 600; color: var(--text); margin-bottom: 0.2rem; }
  .proj-card-path { display: block; font-family: ui-monospace, monospace; font-size: 10px; color: var(--text-faint); }

  /* ── Findings ── */
  .findings-grid {
    display: grid; grid-template-columns: auto 1fr;
    gap: 0.6rem 0.75rem; align-items: start; margin-bottom: 1.5rem;
  }

  .finding-badge {
    display: inline-block; font-family: ui-monospace, monospace;
    font-size: 10px; font-weight: 700; text-transform: uppercase;
    letter-spacing: 0.1em; padding: 0.2rem 0.55rem; border-radius: 4px;
    border: 1px solid; line-height: 1.4; white-space: nowrap; margin-top: 0.5rem;
  }
  .finding-badge-bug        { background: #3b0a0a; color: #f87171; border-color: #7f1d1d; }
  .finding-badge-visual     { background: #2d1a00; color: #fbbf24; border-color: #78350f; }
  .finding-badge-suggestion { background: #0f0b2e; color: #818cf8; border-color: #312e81; }
  .finding-badge-other      { background: #111827; color: #94a3b8; border-color: #1e2d45; }
  html.light .finding-badge-bug        { background: #fee2e2; color: #b91c1c; border-color: #fca5a5; }
  html.light .finding-badge-visual     { background: #fef3c7; color: #92400e; border-color: #fcd34d; }
  html.light .finding-badge-suggestion { background: #e0e7ff; color: #3730a3; border-color: #a5b4fc; }
  html.light .finding-badge-other      { background: #f1f5f9; color: #475569; border-color: #cbd5e1; }

  textarea.finding-input {
    width: 100%; padding: 0.45rem 0.65rem;
    background: var(--surface2); border: 1px solid var(--border);
    border-radius: var(--radius); font-size: 12px; font-family: ui-monospace, monospace;
    color: var(--text); outline: none; transition: border-color 0.12s;
    resize: vertical; line-height: 1.5; margin: 0;
  }
  textarea.finding-input:focus { border-color: var(--accent); }
  textarea.finding-input::placeholder { color: var(--text-faint); font-style: italic; }
  textarea.finding-input.has-content { border-color: #78350f; }

  /* ── Buttons ── */
  .action-row { display: flex; gap: 0.5rem; flex-wrap: wrap; align-items: center; }
  .btn {
    padding: 0.5rem 1rem; border-radius: var(--radius); font-size: 13px;
    font-weight: 500; cursor: pointer; border: 1px solid transparent;
    transition: background 0.12s, border-color 0.12s, color 0.12s; line-height: 1; white-space: nowrap;
  }
  .btn:disabled { opacity: 0.4; cursor: not-allowed; }
  .btn-primary { background: var(--text); color: var(--bg); border-color: var(--text); }
  .btn-primary:hover:not(:disabled) { background: var(--accent); border-color: var(--accent); color: #0b1a1d; }
  .btn-secondary { background: transparent; color: var(--text-dim); border-color: var(--border2); }
  .btn-secondary:hover:not(:disabled) { border-color: var(--text-dim); color: var(--text); }
  .btn-pass { background: transparent; color: var(--pass); border-color: #166534; }
  .btn-pass:hover:not(:disabled) { background: #052e16; border-color: var(--pass); }
  .btn-small { padding: 0.35rem 0.75rem; font-size: 12px; }

  /* ── What changed block ── */
  .changed {
    background: var(--surface2); border: 1px solid var(--border);
    border-left: 2px solid var(--accent); border-radius: var(--radius);
    padding: 0.65rem 0.9rem; margin-bottom: 1.25rem;
  }
  .changed-label {
    font-family: ui-monospace, monospace; font-size: 9px; font-weight: 700;
    letter-spacing: 0.12em; text-transform: uppercase; color: var(--accent); margin-bottom: 0.45rem;
  }
  .changed li {
    font-family: ui-monospace, monospace; font-size: 11.5px;
    color: var(--text-dim); line-height: 1.75; list-style: none;
  }
  .changed li::before { content: '+ '; color: var(--accent); font-weight: 700; }
  .item-count-note { font-size: 12px; color: var(--text-dim); margin-bottom: 1.25rem; }

  /* ── Summary ── */
  .finding-list { margin-bottom: 1.25rem; }
  .finding-item {
    background: var(--surface2); border: 1px solid var(--border);
    border-radius: var(--radius); padding: 0.6rem 0.85rem; margin-bottom: 0.4rem;
  }
  .finding-top { display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.25rem; }
  .finding-desc { font-size: 13px; color: var(--text-dim); line-height: 1.5; }
  .finding-ref { font-family: ui-monospace, monospace; font-size: 10px; color: var(--text-faint); }
  .tag {
    display: inline-block; font-family: ui-monospace, monospace;
    font-size: 9.5px; font-weight: 700; text-transform: uppercase;
    letter-spacing: 0.08em; padding: 0.15rem 0.45rem; border-radius: 3px; line-height: 1.5;
  }
  .tag-bug        { background: #3b0a0a; color: #f87171; border: 1px solid #5a1a1a; }
  .tag-visual     { background: #2d1a00; color: #fbbf24; border: 1px solid #5a3800; }
  .tag-suggestion { background: #0f0b2e; color: #818cf8; border: 1px solid #1e1b4b; }
  .tag-other      { background: #1a1f2e; color: #94a3b8; border: 1px solid #2d3748; }

  /* ── Iframe split ── */
  .item-split { display: flex; flex: 1; min-height: 0; overflow: hidden; }
  .item-form-panel {
    min-width: 380px; max-width: 440px; flex-shrink: 0;
    overflow-y: auto; padding: 1.75rem 2rem 2.5rem;
    border-right: 1px solid var(--border);
  }
  .item-form-panel::-webkit-scrollbar { width: 5px; }
  .item-form-panel::-webkit-scrollbar-track { background: transparent; }
  .item-form-panel::-webkit-scrollbar-thumb { background: var(--border2); border-radius: 2px; }

  .item-iframe-panel { flex: 1; min-width: 0; display: flex; flex-direction: column; background: var(--surface); }
  .iframe-bar {
    flex-shrink: 0; display: flex; align-items: center; gap: 0.6rem;
    padding: 0.4rem 0.75rem;
    background: var(--surface2); border-bottom: 1px solid var(--border);
  }
  .iframe-url {
    font-family: ui-monospace, monospace; font-size: 11px; color: var(--text-faint);
    flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .iframe-open-link {
    flex-shrink: 0; font-family: ui-monospace, monospace; font-size: 10px;
    font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase;
    color: var(--accent); text-decoration: none;
    padding: 0.2rem 0.5rem; border: 1px solid var(--border2); border-radius: 3px;
    transition: background 0.12s, border-color 0.12s;
  }
  .iframe-open-link:hover { background: var(--surface2); border-color: var(--accent); }

  /* ── Terminal cmd box ── */
  .cmd-wrap {
    background: #080c10; border: 1px solid #1a2236; border-radius: var(--radius);
    padding: 0.75rem 1rem; margin: 0.9rem 0 0;
    display: flex; align-items: center; justify-content: space-between; gap: 0.75rem;
  }
  .cmd-text {
    font-family: ui-monospace, 'Cascadia Code', 'Fira Code', monospace; font-size: 13px;
    color: #4ade80; text-shadow: 0 0 10px rgba(74,222,128,0.45), 0 0 24px rgba(74,222,128,0.18);
    letter-spacing: 0.02em;
  }
  .cmd-prompt { color: #16a34a; text-shadow: none; margin-right: 0.15em; opacity: 0.7; }
  .btn-copy-inline {
    flex-shrink: 0; padding: 0.3rem 0.65rem; background: #0f1f14;
    border: 1px solid #1e3a24; border-radius: 3px;
    font-family: ui-monospace, monospace; font-size: 10px; font-weight: 700;
    letter-spacing: 0.06em; text-transform: uppercase; color: #4ade80; cursor: pointer;
    transition: background 0.12s, border-color 0.12s;
  }
  .btn-copy-inline:hover { background: #14291a; border-color: #4ade80; }
  .btn-copy-inline.copied { color: var(--accent); border-color: var(--accent); }

  /* ── Loading ── */
  .loading-dots { display: inline-flex; gap: 4px; align-items: center; }
  .loading-dots span {
    width: 4px; height: 4px; border-radius: 50%; background: var(--text-faint);
    animation: pulse 1.2s ease-in-out infinite;
  }
  .loading-dots span:nth-child(2) { animation-delay: 0.2s; }
  .loading-dots span:nth-child(3) { animation-delay: 0.4s; }
  @keyframes pulse {
    0%, 80%, 100% { transform: scale(0.7); opacity: 0.4; }
    40%           { transform: scale(1);   opacity: 1; }
  }

  .state-icon  { font-size: 1rem; margin-bottom: 0.6rem; color: var(--text-dim); }
  .state-title { font-weight: 600; font-size: 0.95rem; color: var(--text); margin-bottom: 0.3rem; }
  .state-sub   { font-size: 12.5px; color: var(--text-dim); }
  .helper { font-size: 11.5px; color: var(--text-faint); margin-bottom: 0.35rem; }

  .summary-count { font-family: ui-monospace, monospace; font-size: 11px; color: var(--text-dim); margin-bottom: 1.1rem; }
  .summary-count .ok   { color: var(--pass); }
  .summary-count .warn { color: var(--issue); }

  .progress-track { height: 2px; background: var(--border); border-radius: 2px; margin-top: 0.65rem; overflow: hidden; }
  .progress-fill {
    height: 100%; background: linear-gradient(90deg, var(--accent) 0%, var(--accent2) 100%);
    border-radius: 2px; transition: width 0.35s cubic-bezier(0.4,0,0.2,1);
  }

  /* ── Theme pill ── */
  .theme-pill {
    flex-shrink: 0; padding: 0.3rem 0.75rem; background: #1e2d45; border: 1px solid #2d4263;
    border-radius: 20px; font-family: ui-monospace, monospace; font-size: 11px;
    font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase;
    color: #a0aec0; cursor: pointer; line-height: 1; transition: background 0.15s, border-color 0.15s, color 0.15s; white-space: nowrap;
  }
  .theme-pill:hover { background: #2d4263; border-color: #3d5580; color: #f8fafc; }
  html.light .theme-pill { background: #e2e8f0; border-color: #cbd5e1; color: #475569; }
  html.light .theme-pill:hover { background: #cbd5e1; border-color: #b0bdd0; color: #0f172a; }

  /* ── Click inspector ── */
  .inspect-bar {
    flex-shrink: 0; background: var(--surface2); border-bottom: 1px solid var(--border2);
    padding: 0.75rem 1rem; display: grid; grid-template-columns: 1fr 2fr auto;
    gap: 1rem; align-items: start;
  }
  .inspect-label {
    font-family: ui-monospace, monospace; font-size: 9px; font-weight: 700;
    letter-spacing: 0.12em; text-transform: uppercase; color: var(--text-faint);
    display: block; margin-bottom: 0.3rem;
  }
  .inspect-component { font-family: ui-monospace, monospace; font-size: 14px; font-weight: 700; color: var(--accent); }
  .inspect-html {
    font-family: ui-monospace, monospace; font-size: 10.5px; color: #4ade80;
    background: var(--bg); border: 1px solid var(--border); border-radius: 4px;
    padding: 0.4rem 0.6rem; max-height: 100px; overflow: auto;
    white-space: pre-wrap; word-break: break-all;
    text-shadow: 0 0 8px rgba(74,222,128,0.3); margin: 0;
  }
  .inspect-actions { display: flex; flex-direction: column; gap: 0.4rem; align-items: flex-end; }
  .btn-pill {
    font-family: ui-monospace, monospace; font-size: 10px; font-weight: 700;
    letter-spacing: 0.06em; text-transform: uppercase; padding: 0.2rem 0.6rem;
    border-radius: 20px; cursor: pointer; border: 1px solid var(--border2);
    background: var(--surface); color: var(--text-dim); transition: all 0.15s; white-space: nowrap;
  }
  .btn-pill:hover { background: var(--border); color: var(--text); }
  .btn-dismiss { color: var(--text-faint); }

  .inspect-toggle-btn {
    font-family: ui-monospace, monospace; font-size: 10px; font-weight: 700;
    letter-spacing: 0.08em; text-transform: uppercase; padding: 0.2rem 0.65rem;
    border-radius: 20px; cursor: pointer; border: 1px solid var(--border2);
    background: var(--surface2); color: var(--text-dim); transition: all 0.15s;
  }
  .inspect-toggle-btn:hover { background: var(--border); color: var(--text); }
  .inspect-toggle-btn.active { background: rgba(45,212,191,0.15); border-color: var(--accent); color: var(--accent); }
</style>
</head>
<body x-data="app()" x-init="init()">

  <div class="top-strip"></div>

  <div class="shell">

    <!-- ── Sidebar ── -->
    <template x-if="view === 'item' || view === 'summary' || view === 'saved'">
      <div class="sidebar">

        <!-- Project switcher (only when multiple projects) -->
        <template x-if="projects.length > 1">
          <div class="proj-switcher">
            <div class="proj-switcher-label">Projects</div>
            <template x-for="proj in projects" :key="proj.slug">
              <a class="proj-item" :class="{ active: proj.slug === slug }" :href="'/projects/' + proj.slug">
                <span class="proj-dot"></span>
                <span x-text="proj.name"></span>
              </a>
            </template>
          </div>
        </template>

        <div class="sidebar-header">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:0.3rem">
            <div class="sidebar-eyebrow" style="margin-bottom:0">
              Review Queue
              <span x-show="entries.length > 1" x-text="(entryIdx + 1) + ' / ' + entries.length"></span>
            </div>
            <button @click="toggleTheme()" class="theme-pill"
              :title="isLight ? 'Switch to dark mode' : 'Switch to light mode'"
              x-text="isLight ? '☾  Night' : '☀  Day'"></button>
          </div>
          <div class="sidebar-entry-title" x-text="entry ? entry.header : ''"></div>
          <template x-if="entry && entry.items.length > 0">
            <div class="progress-track">
              <div class="progress-fill" :style="'width:' + (reviewedCount / entry.items.length * 100) + '%'"></div>
            </div>
          </template>
        </div>

        <div class="sidebar-items">
          <template x-if="entry">
            <template x-for="(it, idx) in entry.items" :key="idx">
              <div class="sidebar-item" :class="{ active: view === 'item' && idx === itemIdx }" @click="navigateTo(idx)">
                <span class="sidebar-item-icon"
                  :class="{ 's-pass': itemStates[idx] === 'pass', 's-issue': itemStates[idx] === 'issue', 's-pending': !itemStates[idx] }"
                  x-text="itemStates[idx] === 'pass' ? '&#x2713;' : itemStates[idx] === 'issue' ? '&#x26a0;' : '&#x25cb;'">
                </span>
                <span class="sidebar-item-label" x-text="it.label"></span>
              </div>
            </template>
          </template>
        </div>

        <template x-if="entry && entry.whatChanged.length > 0">
          <div class="sidebar-changed">
            <div class="sidebar-changed-toggle" @click="changedOpen = !changedOpen">
              <span class="sidebar-changed-label">What Changed</span>
              <span class="sidebar-changed-chevron" :class="{ open: changedOpen }">&#x25b2;</span>
            </div>
            <template x-if="changedOpen">
              <div class="sidebar-changed-body view-wrap">
                <ul>
                  <template x-for="line in entry.whatChanged" :key="line">
                    <li x-text="line"></li>
                  </template>
                </ul>
              </div>
            </template>
          </div>
        </template>

        <div class="sidebar-done-row">
          <button class="btn btn-secondary btn-small" style="width:100%" @click="view = 'summary'">Done &#x2192;</button>
        </div>

      </div>
    </template>

    <!-- ── Main panel ── -->
    <div class="main">

      <!-- Loading -->
      <template x-if="view === 'loading'">
        <div class="overlay-panel">
          <div class="loading-dots"><span></span><span></span><span></span></div>
        </div>
      </template>

      <!-- Projects list (root / with multiple projects) -->
      <template x-if="view === 'projects'">
        <div class="overlay-panel">
          <div class="intro-panel view-wrap">
            <div class="eyebrow">Review Queue</div>
            <h2>Select a project</h2>
            <p class="section-text" style="margin-bottom:1.25rem">
              <span x-text="projects.length"></span> registered projects
            </p>
            <template x-for="proj in projects" :key="proj.slug">
              <a class="proj-card" :href="'/projects/' + proj.slug">
                <span class="proj-card-name" x-text="proj.name"></span>
                <span class="proj-card-path" x-text="proj.path"></span>
              </a>
            </template>
          </div>
        </div>
      </template>

      <!-- Empty -->
      <template x-if="view === 'empty'">
        <div class="overlay-panel">
          <div class="state-icon">&#x2736;</div>
          <div class="state-title">Queue is clear</div>
          <div class="state-sub" x-text="slug ? 'TO_BE_REVIEWED.md has no PENDING entries.' : 'No projects registered yet. Run: npx review-queue --register /path/to/TO_BE_REVIEWED.md'"></div>
        </div>
      </template>

      <!-- Intro -->
      <template x-if="view === 'intro'">
        <div class="overlay-panel">
          <div class="intro-panel view-wrap">
            <div class="eyebrow">
              <span x-text="projects.length > 1 ? currentProject.name + ' · ' : ''"></span>
              Review Queue
              <span x-show="entries.length > 1" x-text="(entryIdx + 1) + ' / ' + entries.length"></span>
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
            <p class="item-count-note" x-text="entry.items.length + ' items to verify in the running app'"></p>
            <div class="action-row">
              <button class="btn btn-primary" @click="startReview()">Start reviewing &#x2192;</button>
            </div>
          </div>
        </div>
      </template>

      <!-- Item -->
      <template x-if="view === 'item'">
        <div class="item-split view-wrap">

          <div :class="entry && entry.appUrl ? 'item-form-panel' : 'main-scroll'" style="flex:entry && entry.appUrl ? '0 0 auto' : '1'">
            <div class="eyebrow" x-text="'Item ' + (itemIdx + 1) + ' of ' + (entry ? entry.items.length : 0)"></div>
            <div class="item-title" x-text="item ? item.label : ''"></div>

            <template x-if="howToGetThere">
              <div>
                <div class="section-label">How to get there</div>
                <div class="section-text" x-text="howToGetThere"></div>
              </div>
            </template>

            <template x-if="expectedBehavior">
              <div>
                <div class="section-label">Expected behavior</div>
                <div class="section-text" x-text="expectedBehavior"></div>
              </div>
            </template>

            <hr class="divider">
            <div class="section-label" style="margin-bottom:0.75rem">Findings</div>

            <div class="findings-grid">
              <span class="finding-badge finding-badge-bug">Bug</span>
              <textarea class="finding-input" :class="{ 'has-content': (currentFindings.Bug || '').trim() }"
                rows="3" placeholder="Describe any bugs observed…" x-model="currentFindings.Bug"></textarea>

              <span class="finding-badge finding-badge-visual">Visual / UX</span>
              <textarea class="finding-input" :class="{ 'has-content': (currentFindings.Visual || '').trim() }"
                rows="3" placeholder="Layout, contrast, interaction issues…" x-model="currentFindings.Visual"></textarea>

              <span class="finding-badge finding-badge-suggestion">Suggestion</span>
              <textarea class="finding-input" :class="{ 'has-content': (currentFindings.Suggestion || '').trim() }"
                rows="3" placeholder="Improvements or nice-to-haves…" x-model="currentFindings.Suggestion"></textarea>

              <span class="finding-badge finding-badge-other">Other</span>
              <textarea class="finding-input" :class="{ 'has-content': (currentFindings.Other || '').trim() }"
                rows="3" placeholder="Anything else…" x-model="currentFindings.Other"></textarea>
            </div>

            <div class="action-row">
              <button class="btn btn-pass" @click="pass()">&#x2713; Working properly &#x2192;</button>
              <button class="btn btn-primary" :disabled="!hasAnyFinding" @click="markAndNext()">Mark &amp; next &#x2192;</button>
            </div>
          </div>

          <!-- Iframe panel -->
          <template x-if="entry && entry.appUrl">
            <div class="item-iframe-panel">
              <div class="iframe-bar">
                <span class="iframe-url" x-text="entry.appUrl"></span>
                <button class="inspect-toggle-btn" :class="{ active: inspectorMode }"
                  @click="toggleInspector()"
                  x-text="inspectorMode ? '✕ Inspect' : '⊕ Inspect'">
                </button>
                <a class="iframe-open-link" :href="entry.appUrl" target="_blank" rel="noopener">&#x2197; Open tab</a>
              </div>

              <template x-if="inspected && entry && entry.appUrl">
                <div class="inspect-bar" x-transition>
                  <div class="inspect-left">
                    <span class="inspect-label">Component</span>
                    <span class="inspect-component"
                      x-text="inspected.component ? '&lt;' + inspected.component + '&gt;' : '(no component)'"></span>
                  </div>
                  <div class="inspect-right">
                    <span class="inspect-label">HTML</span>
                    <pre class="inspect-html" x-text="inspected.html"></pre>
                  </div>
                  <div class="inspect-actions">
                    <button class="btn-pill" @click="copy(inspected.component ? '&lt;' + inspected.component + '&gt;' : '')">Copy component</button>
                    <button class="btn-pill" @click="copy(inspected.html)">Copy HTML</button>
                    <button class="btn-pill btn-dismiss" @click="inspected = null">&#x2715;</button>
                  </div>
                </div>
              </template>

              <iframe class="app-iframe" :src="iframeSrc" style="border:none;width:100%;flex:1;min-height:0"
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups"></iframe>
            </div>
          </template>

        </div>
      </template>

      <!-- Summary -->
      <template x-if="view === 'summary'">
        <div class="main-scroll view-wrap">
          <div class="eyebrow">Summary</div>
          <h2 x-text="allFindings.length === 0 ? 'All items passing' : allFindings.length + (allFindings.length === 1 ? ' issue found' : ' issues found')"></h2>
          <div class="summary-count">
            <span x-show="allFindings.length === 0" class="ok">&#x2713; Ready to ship</span>
            <span x-show="allFindings.length > 0" class="warn">&#x26a0; Review needed</span>
            &nbsp;&mdash;&nbsp;<span x-text="entry ? entry.header : ''"></span>
          </div>

          <template x-if="allFindings.length > 0">
            <div class="finding-list">
              <template x-for="f in allFindings" :key="f.itemLabel + f.category + f.description">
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

          <div class="action-row" style="margin-bottom:1.5rem">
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
        <div class="overlay-panel">
          <div class="intro-panel view-wrap">
            <template x-if="lastVerdict === 'good'">
              <div>
                <div class="eyebrow">Cleared</div>
                <h2>Entry removed</h2>
                <p class="meta" style="margin-bottom:1rem">No issues found — entry deleted from TO_BE_REVIEWED.md.</p>
              </div>
            </template>
            <template x-if="lastVerdict !== 'good'">
              <div>
                <div class="eyebrow">Done</div>
                <h2>Findings saved</h2>
                <p class="meta" style="margin-bottom:1rem">TO_BE_REVIEWED.md updated. Run the command below in Claude Code to generate a fix plan.</p>
                <div class="cmd-wrap">
                  <div class="cmd-text"><span class="cmd-prompt">&#x25b6;</span> /review-queue</div>
                  <button class="btn-copy-inline" :class="{ copied: copied }" @click="copy('/review-queue')" x-text="copied ? 'Copied!' : 'Copy'"></button>
                </div>
              </div>
            </template>
            <div class="action-row" style="margin-top:1.25rem">
              <template x-if="entryIdx < entries.length">
                <button class="btn btn-primary" @click="nextEntry()">Next entry &#x2192;</button>
              </template>
              <template x-if="entryIdx >= entries.length">
                <button class="btn btn-secondary" @click="window.close()">Close</button>
              </template>
            </div>
          </div>
        </div>
      </template>

    </div><!-- /main -->
  </div><!-- /shell -->

<script>
function app() {
  return {
    view: 'loading',
    slug: '',
    projects: [],
    entries: [],
    entryIdx: 0,
    itemIdx: 0,
    findings: [],
    itemFindings: {},
    itemStates: {},
    form: { category: 'Bug', description: '' },
    copied: false,
    changedOpen: false,
    isLight: false,
    inspected: null,
    inspectorMode: false,
    lastVerdict: null,

    get entry() { return this.entries[this.entryIdx]; },
    get item()  { return this.entry ? this.entry.items[this.itemIdx] : null; },

    get currentProject() { return this.projects.find(p => p.slug === this.slug) || null; },

    get currentFindings() {
      if (!this.itemFindings[this.itemIdx]) {
        this.itemFindings[this.itemIdx] = { Bug: '', Visual: '', Suggestion: '', Other: '' };
      }
      return this.itemFindings[this.itemIdx];
    },

    get hasAnyFinding() {
      const f = this.currentFindings;
      return (f.Bug||'').trim() || (f.Visual||'').trim() || (f.Suggestion||'').trim() || (f.Other||'').trim();
    },

    get reviewedCount() { return Object.keys(this.itemStates).length; },

    get allFindings() {
      const result = [];
      if (!this.entry) return result;
      this.entry.items.forEach((it, idx) => {
        const f = this.itemFindings[idx];
        if (!f) return;
        ['Bug', 'Visual', 'Suggestion', 'Other'].forEach(cat => {
          const val = (f[cat] || '').trim();
          if (val) result.push({ itemLabel: it.label, category: cat, description: val });
        });
      });
      return result;
    },

    get iframeSrc() {
      if (!this.entry || !this.entry.appUrl) return '';
      const base = this.entry.appUrl.replace(/\/$/, '');
      const desc = (this.item && this.item.description) ? this.item.description : '';
      const semiIdx = desc.indexOf(';');
      const howTo = semiIdx !== -1 ? desc.slice(0, semiIdx) : desc;
      const pathMatch = howTo.match(new RegExp('\x60(\\/[a-z\\-\\/]+)\x60'));
      const appPath = pathMatch ? pathMatch[1] : '';
      return '/proxy?url=' + encodeURIComponent(base + appPath);
    },

    get howToGetThere() {
      const desc = (this.item && this.item.description) ? this.item.description : '';
      if (!desc) return '';
      const semiIdx = desc.indexOf(';');
      if (semiIdx !== -1) return desc.slice(0, semiIdx).trim();
      const m = desc.match(/^(.*?)\s+(?:does |verify |confirm )/i);
      if (m) return m[1].trim();
      return '';
    },

    get expectedBehavior() {
      const desc = (this.item && this.item.description) ? this.item.description : '';
      if (!desc) return '';
      const semiIdx = desc.indexOf(';');
      if (semiIdx !== -1) return desc.slice(semiIdx + 1).trim();
      const m = desc.match(/^.*?\s+((?:does |verify |confirm ).*)$/i);
      if (m) return m[1].trim();
      return desc;
    },

    async init() {
      this.isLight = document.documentElement.classList.contains('light');

      const m = location.pathname.match(/^\/projects\/([^/]+)/);
      this.slug = m ? m[1] : '';

      const [projRes, entriesRes] = await Promise.all([
        fetch('/api/projects'),
        this.slug ? fetch('/api/projects/' + this.slug + '/entries') : Promise.resolve(null),
      ]);
      this.projects = await projRes.json();

      if (!this.slug) {
        if (this.projects.length === 1) {
          location.replace('/projects/' + this.projects[0].slug);
          return;
        }
        this.view = this.projects.length > 1 ? 'projects' : 'empty';
        return;
      }

      this.entries = entriesRes ? await entriesRes.json() : [];
      this.view = this.entries.length > 0 ? 'intro' : 'empty';

      window.addEventListener('message', e => {
        if (e.data?.type === 'rq-inspect') {
          this.inspected = { component: e.data.component, html: e.data.html };
        }
      });
    },

    toggleTheme() {
      this.isLight = !this.isLight;
      document.documentElement.classList.toggle('light', this.isLight);
      localStorage.setItem('rq-theme', this.isLight ? 'light' : 'dark');
    },

    toggleInspector() {
      this.inspectorMode = !this.inspectorMode;
      if (!this.inspectorMode) this.inspected = null;
      const iframe = document.querySelector('.app-iframe');
      if (iframe?.contentWindow) {
        iframe.contentWindow.postMessage({ type: 'rq-inspector-toggle', active: this.inspectorMode }, '*');
      }
    },

    startReview() {
      this.itemIdx = 0; this.itemFindings = {}; this.itemStates = {};
      this.findings = []; this.changedOpen = false; this.view = 'item';
    },

    navigateTo(idx) { this.itemIdx = idx; this.view = 'item'; },

    pass() { this.itemStates[this.itemIdx] = 'pass'; this.advance(); },

    markAndNext() {
      if (this.hasAnyFinding) this.itemStates[this.itemIdx] = 'issue';
      this.advance();
    },

    advance() {
      if (!this.entry) return;
      const total = this.entry.items.length;
      let next = -1;
      for (let i = this.itemIdx + 1; i < total; i++) {
        if (!this.itemStates[i]) { next = i; break; }
      }
      if (next === -1) {
        for (let i = 0; i < this.itemIdx; i++) {
          if (!this.itemStates[i]) { next = i; break; }
        }
      }
      if (next !== -1) { this.itemIdx = next; this.view = 'item'; }
      else { this.view = 'summary'; }
    },

    async save() {
      this.findings = this.allFindings;
      const verdict = this.findings.length > 0 ? 'issues' : 'good';
      await fetch('/api/projects/' + this.slug + '/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ header: this.entry.header, findings: this.findings, verdict }),
      });
      this.lastVerdict = verdict;
      if (verdict === 'good') this.entries.splice(this.entryIdx, 1);
      this.view = 'saved';
    },

    nextEntry() {
      if (this.lastVerdict !== 'good') this.entryIdx++;
      this.itemIdx = 0; this.findings = [];
      this.itemFindings = {}; this.itemStates = {}; this.view = 'intro';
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

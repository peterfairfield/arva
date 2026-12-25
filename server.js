// Arva site: the wiki's .md pages, the timeline and map, and the Seed Machine
// question sets that experts (Bolverk) answer by link.
const express = require('express');
const fs = require('fs');
const path = require('path');
const { marked } = require('marked');
const { pool } = require('./db');

const ROOT = __dirname;
const app = express();
app.disable('x-powered-by');
app.use(express.urlencoded({ extended: false, limit: '200kb' }));

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Folders that hold wiki pages; anything else is not served as a page.
const PAGE_DIRS = new Set(['a', 'pc', 'p', 'f', 'l', 'g', 't', 's', 'e', 'i', 'r', 'sb', 'c', 'misc', 'x', 'seed']);

function layout(title, body, { wide = false } = {}) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Arva</title><link rel="stylesheet" href="/static/site.css"></head>
<body><header class="top"><a class="brand" href="/">Arva</a>
<nav><a href="/t/campaigns.md">Campaigns</a><a href="/site/timeline.html">Timeline</a><a href="/site/map.html">Map</a><a href="/questions">Questions</a></nav>
<form class="search" action="/search"><input name="q" placeholder="Search the wiki" aria-label="Search the wiki"></form></header>
<main class="${wide ? 'wide' : ''}">${body}</main>
<footer>Arva is a homebrew setting and the play group's records. <a href="https://github.com/peterfairfield/arva">Source on GitHub</a>.</footer>
</body></html>`;
}

function safeFile(rel) {
  const full = path.resolve(ROOT, '.' + rel);
  if (!full.startsWith(ROOT + path.sep)) return null;
  const top = path.relative(ROOT, full).split(path.sep)[0];
  if (!PAGE_DIRS.has(top) && path.relative(ROOT, full) !== 'README.md') return null;
  return fs.existsSync(full) && fs.statSync(full).isFile() ? full : null;
}

function renderMd(file, rel) {
  const md = fs.readFileSync(file, 'utf8');
  const title = (md.match(/^#{1,2}\s+(.+)$/m) || [, rel])[1];
  const gh = `https://github.com/peterfairfield/arva/edit/main${rel}`;
  return layout(title, `<article class="page">${marked.parse(md)}</article>
<p class="edit"><a href="${esc(gh)}">Edit this page on GitHub</a></p>`);
}

app.use('/static', express.static(path.join(ROOT, 'public'), { maxAge: '1h' }));
app.use('/site', express.static(path.join(ROOT, 'site'), { maxAge: '10m' }));
app.use('/images', express.static(path.join(ROOT, 'images'), { maxAge: '1d' }));

app.get('/', (req, res) => res.send(renderMd(path.join(ROOT, 'README.md'), '/README.md')));
app.get('/healthz', (req, res) => res.send('ok'));

app.get(/\.md$/, (req, res, next) => {
  const file = safeFile(decodeURIComponent(req.path));
  if (!file) return next();
  res.send(renderMd(file, req.path));
});

// Simple full-text search over the pages.
let INDEX = null;
function index() {
  if (INDEX) return INDEX;
  INDEX = [];
  for (const dir of PAGE_DIRS) {
    const d = path.join(ROOT, dir);
    if (!fs.existsSync(d)) continue;
    const walk = p => fs.readdirSync(p, { withFileTypes: true }).forEach(e => {
      const f = path.join(p, e.name);
      if (e.isDirectory()) walk(f);
      else if (e.name.endsWith('.md')) {
        const text = fs.readFileSync(f, 'utf8');
        INDEX.push({ rel: '/' + path.relative(ROOT, f).split(path.sep).join('/'), title: (text.match(/^#\s+(.+)$/m) || [, e.name])[1], text });
      }
    });
    walk(d);
  }
  return INDEX;
}
app.get('/search', (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 80);
  if (!q) return res.redirect('/');
  const needle = q.toLowerCase();
  const hits = index().filter(p => p.text.toLowerCase().includes(needle))
    .map(p => { const i = p.text.toLowerCase().indexOf(needle); return { ...p, snip: p.text.slice(Math.max(0, i - 90), i + 160).replace(/\s+/g, ' '), score: (p.title.toLowerCase().includes(needle) ? 10 : 0) }; })
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, 60);
  res.send(layout(`Search: ${q}`, `<h1>Search: ${esc(q)}</h1><p class="muted">${hits.length} page${hits.length === 1 ? '' : 's'}${hits.length === 60 ? ' (first 60)' : ''}</p>
<ul class="hits">${hits.map(h => `<li><a href="${esc(h.rel)}">${esc(h.title)}</a> <span class="muted">${esc(h.rel)}</span><br><span class="snip">…${esc(h.snip)}…</span></li>`).join('')}</ul>`));
});

// ---- Seed Machine question sets ----
const needDb = (req, res, next) => pool ? next() : res.status(503).send(layout('Questions', '<h1>Questions</h1><p>The question database is not connected here.</p>'));

app.get('/questions', needDb, async (req, res) => {
  const { rows } = await pool.query(`SELECT s.slug, s.title, s.expert, s.status, s.created_at,
      count(DISTINCT q.id)::int AS total,
      count(DISTINCT a.question_id) FILTER (WHERE a.choice IS DISTINCT FROM 'Later')::int AS answered
    FROM question_sets s LEFT JOIN questions q ON q.set_id = s.id LEFT JOIN answers a ON a.question_id = q.id
    GROUP BY s.id ORDER BY s.created_at DESC`);
  res.send(layout('Questions', `<h1>Seed Machine</h1>
<p>Sets of questions about Arva, for the people who know. Each set is answered through a private link sent to its expert.</p>
<table class="sets"><tr><th>Set</th><th>For</th><th>Answered</th><th>Status</th></tr>
${rows.map(r => `<tr><td>${esc(r.title)}</td><td>${esc(r.expert)}</td><td>${r.answered} / ${r.total}</td><td>${esc(r.status)}</td></tr>`).join('')}</table>`));
});

async function loadSet(token) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const s = await pool.query('SELECT * FROM question_sets WHERE token = $1', [token]);
  if (!s.rows[0]) return null;
  const q = await pool.query(`SELECT q.*, a.choice, a.text, a.answered_at FROM questions q
    LEFT JOIN LATERAL (SELECT choice, text, answered_at FROM answers WHERE question_id = q.id ORDER BY answered_at DESC LIMIT 1) a ON true
    WHERE q.set_id = $1 ORDER BY q.position`, [s.rows[0].id]);
  return { set: s.rows[0], questions: q.rows };
}

function linkify(text) {
  // [Label](/path.md) -> link; everything else escaped.
  return esc(text).replace(/\[([^\]]+)\]\((\/[^)\s]+)\)/g, (m, l, h) => `<a href="${h}" target="_blank">${l}</a>`);
}

app.get('/ask/:token', needDb, async (req, res) => {
  const data = await loadSet(req.params.token);
  if (!data) return res.status(404).send(layout('Not found', '<h1>That link isn’t valid.</h1>'));
  const { set, questions } = data;
  const done = questions.filter(q => q.choice && q.choice !== 'Later').length;
  const saved = req.query.saved ? `<p class="saved">Saved. Thank you! ${done} of ${questions.length} answered; you can come back to this link any time.</p>` : '';
  const body = `<h1>${esc(set.title)}</h1>${saved}
<p class="intro">${linkify(set.intro)}</p>
<p class="muted">${done} of ${questions.length} answered. Answer as many as you like; pick “Later” to skip one. Your answers save when you press <b>Save</b> at the bottom, and you can change them later.</p>
<form method="post" class="ask">
${questions.map((q, i) => {
    const opts = [...q.options, { label: 'Other', description: 'Write your own answer below.' }, { label: 'Later', description: 'Skip for now.' }];
    return `<fieldset class="q${q.choice && q.choice !== 'Later' ? ' answered' : ''}" id="q${q.id}">
<legend><span class="num">${i + 1}</span> <span class="topic">${esc(q.topic)}</span></legend>
<p class="question">${linkify(q.question)}</p>
${q.context ? `<p class="context">${linkify(q.context)}</p>` : ''}
<div class="opts">${opts.map(o => `<label class="opt"><input type="radio" name="c_${q.id}" value="${esc(o.label)}"${q.choice === o.label ? ' checked' : ''}>
<span><b>${esc(o.label)}</b>${o.description ? `<small>${esc(o.description)}</small>` : ''}</span></label>`).join('')}</div>
<label class="notes">In your words (optional, or required for “Other”)<textarea name="t_${q.id}" rows="3" maxlength="4000">${esc(q.text || '')}</textarea></label>
</fieldset>`; }).join('')}
<div class="savebar"><button type="submit">Save answers</button></div>
</form>`;
  res.send(layout(set.title, body));
});

app.post('/ask/:token', needDb, async (req, res) => {
  const data = await loadSet(req.params.token);
  if (!data) return res.status(404).send(layout('Not found', '<h1>That link isn’t valid.</h1>'));
  if (data.set.status !== 'open') return res.status(409).send(layout('Closed', '<h1>This set is closed.</h1>'));
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const q of data.questions) {
      const valid = new Set([...q.options.map(o => o.label), 'Other', 'Later']);
      let choice = req.body[`c_${q.id}`];
      const text = String(req.body[`t_${q.id}`] || '').trim().slice(0, 4000);
      if (choice && !valid.has(choice)) choice = null;
      if (!choice && text) choice = 'Other';
      if (!choice) continue;
      if (choice === q.choice && text === (q.text || '')) continue; // unchanged
      await client.query('INSERT INTO answers (question_id, choice, text) VALUES ($1, $2, $3)', [q.id, choice, text]);
    }
    await client.query('COMMIT');
  } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
  res.redirect(303, `/ask/${req.params.token}?saved=1`);
});

app.use((req, res) => res.status(404).send(layout('Not found', '<h1>Page not found</h1><p><a href="/">Back to the index</a></p>')));
app.use((err, req, res, next) => { console.error(err); res.status(500).send(layout('Error', '<h1>Something went wrong.</h1>')); });

const port = process.env.PORT || 8080;
app.listen(port, () => console.log(`arva site on :${port}`));

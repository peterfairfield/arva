// Arva site: the wiki's .md pages, the timeline and map, and the Seed Machine
// questions (questions.js) that experts (Bolverk) answer by link.
const express = require('express');
const fs = require('fs');
const path = require('path');
const { marked } = require('marked');
const { pool } = require('./db');

const ROOT = __dirname;
const app = express();
app.disable('x-powered-by');
app.use(express.urlencoded({ extended: false, limit: '200kb' }));

// Changes with the stylesheet, so browsers don't keep an old copy after a deploy.
const CSS_VERSION = require('crypto').createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'public/site.css'))).digest('hex').slice(0, 8);

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Folders that hold wiki pages; anything else is not served as a page.
const PAGE_DIRS = new Set(['a', 'pc', 'p', 'f', 'l', 'g', 't', 's', 'e', 'i', 'r', 'sb', 'c', 'misc', 'x', 'seed']);

function layout(title, body, { wide = false } = {}) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Arva</title><link rel="stylesheet" href="/static/site.css?v=${CSS_VERSION}"></head>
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

require('./questions')(app, { pool, layout, esc });

app.use((req, res) => res.status(404).send(layout('Not found', '<h1>Page not found</h1><p><a href="/">Back to the index</a></p>')));
app.use((err, req, res, next) => { console.error(err); res.status(500).send(layout('Error', '<h1>Something went wrong.</h1>')); });

const port = process.env.PORT || 8080;
app.listen(port, () => console.log(`arva site on :${port}`));

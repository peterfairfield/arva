// Seed Machine questions. An expert's private link opens an overview; from there
// they answer 20 at a time, by topic or tag, or one after another.
const PAGE = 20;
const pad = n => String(n).padStart(6, '0');

module.exports = (app, { pool, layout, esc }) => {
  const h = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
  const needDb = (req, res, next) => pool ? next() : res.status(503).send(layout('Questions', '<h1>Questions</h1><p>The question database is not connected here.</p>'));
  const notFound = res => res.status(404).send(layout('Not found', '<h1>That link isn’t valid.</h1>'));
  // [Label](/path.md) becomes a link; everything else is escaped.
  const linkify = t => esc(t).replace(/\[([^\]]+)\]\((\/[^)\s]+)\)/g, (m, l, href) => `<a href="${href}" target="_blank">${l}</a>`);

  // Public progress: counts only, no answers and no private links.
  app.get('/questions', needDb, h(async (req, res) => {
    const { rows } = await pool.query(`SELECT s.expert, q.topic, count(*)::int AS total, count(*) FILTER (WHERE a.done)::int AS answered
      FROM questions q JOIN question_sets s ON s.id = q.set_id
      LEFT JOIN LATERAL (SELECT choice <> 'Later' AS done FROM answers WHERE question_id = q.id ORDER BY answered_at DESC, id DESC LIMIT 1) a ON true
      WHERE q.retired IS NULL OR a.done GROUP BY 1, 2 ORDER BY 1, min(q.number)`);
    const sum = k => rows.reduce((n, r) => n + r[k], 0);
    res.send(layout('Questions', `<h1>Seed Machine</h1>
<p>Questions about Arva for the people who know. Each expert answers through a private link, and the answers go into the wiki pages.</p>
<p><b>${sum('answered')} of ${sum('total')} answered.</b></p>
<table class="sets"><tr><th>Topic</th><th>For</th><th>Answered</th></tr>
${rows.map(r => `<tr><td>${esc(r.topic)}</td><td>${esc(r.expert)}</td><td>${r.answered} / ${r.total}</td></tr>`).join('')}</table>`));
  }));

  app.use('/ask', (req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'same-origin' });
    next();
  }, needDb);

  // Every question for the expert behind a token, with the latest answer to each.
  async function bank(token) {
    if (!/^[A-Za-z0-9_-]{16,80}$/.test(token)) return null;
    const { rows: [e] } = await pool.query('SELECT name, token FROM experts WHERE token = $1', [token]);
    if (!e) return null;
    const { rows } = await pool.query(`SELECT q.*, a.choice, a.text, a.question_revision FROM questions q JOIN question_sets s ON s.id = q.set_id
      LEFT JOIN LATERAL (SELECT choice, text, question_revision FROM answers WHERE question_id = q.id ORDER BY answered_at DESC, id DESC LIMIT 1) a ON true
      WHERE s.expert = $1 ORDER BY q.number`, [e.name]);
    for (const q of rows) {
      q.answered = !!q.choice && q.choice !== 'Later';
      q.stale = !!q.choice && q.question_revision < q.revision;
      if (q.stale && !q.answered) { q.choice = null; q.reworded = true; } // put off, then reworded: ask again
      q.state = q.answered ? 'answered' : q.choice === 'Later' ? 'later' : 'open';
    }
    return { name: e.name, base: `/ask/${e.token}`, all: rows, live: rows.filter(q => !q.retired || q.answered) };
  }

  const url = (base, p, params) => {
    const s = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
    return esc(`${base}${p}${s ? '?' + s : ''}`);
  };
  const clean = q => ({ topic: typeof q.topic === 'string' ? q.topic : '', tag: typeof q.tag === 'string' ? q.tag : '', state: ['open', 'later', 'answered'].includes(q.state) ? q.state : '' });
  const pick = (qs, f) => qs.filter(q => (!f.topic || q.topic === f.topic) && (!f.tag || q.tags.includes(f.tag)) && (!f.state || q.state === f.state));
  const name = f => [f.topic, f.tag && `Tagged “${f.tag}”`, f.state && { open: 'not answered', later: 'put off for later', answered: 'answered' }[f.state]].filter(Boolean).join(', ') || 'All questions';

  function card(q, base) {
    const opts = [...q.options, { label: 'Other', description: 'Write your own answer below.' }, { label: 'Later', description: 'Skip for now.' }];
    return `<fieldset class="q${q.answered ? ' answered' : ''}" id="q${q.number}">
<legend><a class="num" href="${base}/q/${q.number}">${pad(q.number)}</a> <a class="topic" href="${url(base, '/list', { topic: q.topic })}">${esc(q.topic)}</a></legend>
<input type="hidden" name="r_${q.id}" value="${q.revision}">
<p class="question">${linkify(q.question)}</p>
${q.revision > 1 && !q.answered ? `<p class="revised"><b>Reworded.</b> ${linkify(q.note || 'An earlier answer changed this question.')}</p>` : ''}
${q.stale && q.answered ? `<p class="revised">You answered an earlier wording of this question: <b>${esc(q.choice)}</b>. That answer is kept.</p>` : ''}
${q.context ? `<p class="context">${linkify(q.context)}</p>` : ''}
<div class="opts">${opts.map(o => `<label class="opt"><input type="radio" name="c_${q.id}" value="${esc(o.label)}"${q.choice === o.label ? ' checked' : ''}>
<span><b>${esc(o.label)}</b>${o.description ? `<small>${esc(o.description)}</small>` : ''}</span></label>`).join('')}</div>
<label class="notes">In your words (optional; needed for “Other”)<textarea name="t_${q.id}" rows="3" maxlength="4000">${esc(q.text || '')}</textarea></label>
<p class="tags">${q.tags.map(t => `<a class="tag" href="${url(base, '/list', { tag: t })}">${esc(t)}</a>`).join(' ')}</p>
</fieldset>`;
  }
  // Warn before leaving a page with unsaved answers.
  const guard = `<script>(() => { let dirty = false; const f = document.querySelector('form.ask');
f.addEventListener('input', () => dirty = true); f.addEventListener('submit', () => dirty = false);
addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); }); })()</script>`;
  const savedNote = req => req.query.saved ? '<p class="saved">Saved. Thank you!</p>' : '';
  const bar = (n, total) => `<span class="bar" role="img" aria-label="${n} of ${total} answered"><i style="width:${total ? Math.round(100 * n / total) : 0}%"></i></span>`;
  const done = qs => qs.filter(q => q.answered).length;
  const batchOf = q => Math.ceil(q.number / PAGE);
  const batchName = n => `${pad((n - 1) * PAGE + 1)}–${pad(n * PAGE)}`;

  // The questions grouped by batch, topic and tag, in number order (tags A to Z).
  function groups(live) {
    const batches = new Map(), topics = new Map(), tags = new Map();
    const add = (m, k, q) => m.has(k) ? m.get(k).push(q) : m.set(k, [q]);
    for (const q of live) { add(batches, batchOf(q), q); add(topics, q.topic, q); q.tags.forEach(t => add(tags, t, q)); }
    return { batches, topics, tags: new Map([...tags].sort((x, y) => x[0].localeCompare(y[0]))) };
  }

  // Navigation shown on every page of the bank. `at` says where we are:
  // { home, next, batch, topic, tag, here }.
  function bankNav(b, at = {}) {
    const g = groups(b.live), on = yes => yes ? ' aria-current="true"' : '';
    const item = (href, label, qs, yes) => `<a href="${href}"${on(yes)}>${esc(label)} <small>${done(qs)}/${qs.length}</small></a>`;
    const menu = (label, yes, items) => `<details name="bank"><summary${yes ? ' class="on"' : ''}>${label}</summary><div class="menu">${items.join('')}</div></details>`;
    return `<nav class="bank" aria-label="Question bank"><a href="${b.base}"${on(at.home)}>Overview</a>
${menu('Batches', at.batch, [...g.batches].map(([n, qs]) => item(`${b.base}/batch/${n}`, batchName(n), qs, at.batch === n)))}
${menu('Topics', at.topic, [...g.topics].map(([t, qs]) => item(url(b.base, '/list', { topic: t }), t, qs, at.topic === t)))}
${menu('Tags', at.tag, [...g.tags].map(([t, qs]) => item(url(b.base, '/list', { tag: t }), t, qs, at.tag === t)))}
<a href="${b.base}/next"${on(at.next)}>One by one</a>
<form action="${b.base}/go"><input name="n" inputmode="numeric" pattern="[0-9]*" maxlength="6" placeholder="Go to no." aria-label="Go to question number"></form></nav>
${at.here ? `<p class="crumbs"><a href="${b.base}">Question bank</a> › ${esc(at.here)}</p>` : ''}`;
  }
  // Jump links to the questions on this page.
  const jump = qs => qs.length < 2 ? '' : `<nav class="jump" aria-label="Questions on this page">${qs.map(q =>
    `<a href="#q${q.number}" class="${q.state}" title="${pad(q.number)}, ${{ answered: 'answered', later: 'put off for later', open: 'not answered' }[q.state]}">${q.number}</a>`).join('')}</nav>`;

  app.get('/ask/:token', h(async (req, res) => {
    const b = await bank(req.params.token);
    if (!b) { // an older link to a single set
      const { rows: [s] } = await pool.query(`SELECT e.token, (SELECT min(number) FROM questions WHERE set_id = s.id) AS first
        FROM question_sets s JOIN experts e ON e.name = s.expert WHERE s.token = $1`, [req.params.token]);
      return s ? res.redirect(302, `/ask/${s.token}/batch/${Math.ceil((s.first || 1) / PAGE)}`) : notFound(res);
    }
    const { live, base } = b, open = live.filter(q => !q.answered);
    const { batches, topics, tags } = groups(live);
    const later = live.filter(q => q.state === 'later').length;
    const reworded = open.filter(q => q.revision > 1);
    res.send(layout(`Questions for ${b.name}`, `${bankNav(b, { home: true })}<h1>Questions for ${esc(b.name)}</h1>
<p class="intro">These are the gaps in the wiki that only you can fill. Answer them one after another, take a batch of 20, or pick a topic. Your answers go into the public wiki pages, so leave out anything the players shouldn’t read yet.</p>
<p>${bar(done(live), live.length)} ${done(live)} of ${live.length} answered</p>
<p>${open.length ? `<a class="button" href="${base}/next">${done(live) ? 'Carry on answering' : 'Start answering'}</a>` : '<b>All answered. Thank you!</b>'}
${later ? ` <a href="${url(base, '/list', { state: 'later' })}">${later} put off for later</a>` : ''}</p>
${reworded.length ? `<p class="revised"><b>Reworded because of your answers:</b> ${reworded.map(q => `<a href="${base}/q/${q.number}">${pad(q.number)}</a>`).join(', ')}</p>` : ''}
<h2 id="batches">Batches of 20</h2>
<div class="cards">${[...batches].map(([n, qs]) => `<a class="cardlink" href="${base}/batch/${n}"><b>${batchName(n)}</b>${bar(done(qs), qs.length)}<small>${done(qs)} of ${qs.length} answered</small></a>`).join('')}</div>
<h2 id="topics">Topics</h2>
<div class="cards">${[...topics].map(([t, qs]) => `<a class="cardlink" href="${url(base, '/list', { topic: t })}"><b>${esc(t)}</b>${bar(done(qs), qs.length)}<small>${done(qs)} of ${qs.length} answered</small></a>`).join('')}</div>
<h2 id="tags">Tags</h2>
<p class="tags">${[...tags].map(([t, qs]) => `<a class="tag" href="${url(base, '/list', { tag: t })}">${esc(t)} <small>${qs.length}</small></a>`).join(' ')}</p>`));
  }));

  const form = (b, qs, back, buttons) => `<form method="post" action="${b.base}/save" class="ask"><input type="hidden" name="back" value="${back}">
${qs.map(q => card(q, b.base)).join('')}<div class="savebar">${buttons}</div></form>${guard}`;

  app.get('/ask/:token/batch/:n', h(async (req, res) => {
    const b = await bank(req.params.token), n = Number(req.params.n);
    if (!b) return notFound(res);
    const qs = b.live.filter(q => batchOf(q) === n);
    if (!qs.length) return notFound(res);
    const title = `Questions ${batchName(n)}`, has = m => b.live.some(q => batchOf(q) === m);
    res.send(layout(title, `${bankNav(b, { batch: n, here: title })}<h1>${title}</h1>${savedNote(req)}
<p class="muted">${done(qs)} of ${qs.length} answered. Answer as many as you like, then press <b>Save answers</b>. You can change them later.</p>
${jump(qs)}
${form(b, qs, `/batch/${n}`, '<button>Save answers</button>')}
<p class="pager">${has(n - 1) ? `<a href="${b.base}/batch/${n - 1}">‹ Previous 20</a>` : ''} ${has(n + 1) ? `<a href="${b.base}/batch/${n + 1}">Next 20 ›</a>` : ''}</p>`));
  }));

  app.get('/ask/:token/list', h(async (req, res) => {
    const b = await bank(req.params.token);
    if (!b) return notFound(res);
    const f = clean(req.query), found = pick(b.live, f), pages = Math.max(1, Math.ceil(found.length / PAGE));
    const page = Math.min(pages, Math.max(1, parseInt(req.query.page, 10) || 1));
    const qs = found.slice((page - 1) * PAGE, page * PAGE), title = name(f);
    const chip = (label, state) => `<a class="tag${f.state === state ? ' on' : ''}" href="${url(b.base, '/list', { ...f, state })}">${label}</a>`;
    // "back" keeps the same page unless saving changes what the filter shows.
    res.send(layout(title, `${bankNav(b, { topic: f.topic, tag: f.tag, here: title })}<h1>${esc(title)}</h1>${savedNote(req)}
<p class="tags">${chip('All', '')} ${chip('Not answered', 'open')} ${chip('Later', 'later')} ${chip('Answered', 'answered')}</p>
<p class="muted">${found.length} question${found.length === 1 ? '' : 's'}${pages > 1 ? `, page ${page} of ${pages}` : ''}.
${found.some(q => !q.answered) ? `<a href="${url(b.base, '/next', { topic: f.topic, tag: f.tag })}">Answer these one after another</a>` : ''}</p>
${jump(qs)}
${qs.length ? form(b, qs, url('', '/list', { ...f, page: f.state ? '' : page > 1 ? page : '' }), '<button>Save answers</button>') : ''}
<p class="pager">${page > 1 ? `<a href="${url(b.base, '/list', { ...f, page: page - 1 })}">‹ Previous</a>` : ''} ${page < pages ? `<a href="${url(b.base, '/list', { ...f, page: page + 1 })}">Next ›</a>` : ''}</p>`));
  }));

  app.get('/ask/:token/q/:n', h(async (req, res) => {
    const b = await bank(req.params.token), q = b?.live.find(x => x.number === Number(req.params.n));
    if (!q) return notFound(res);
    const title = `Question ${pad(q.number)}`;
    res.send(layout(title, `${bankNav(b, { here: title })}<h1>${title}</h1>${savedNote(req)}${form(b, [q], `/q/${q.number}`, '<button>Save answer</button>')}`));
  }));

  // "Go to no." box: 26 and 000026 both open question 000026.
  app.get('/ask/:token/go', h(async (req, res) => {
    const b = await bank(req.params.token);
    if (!b) return notFound(res);
    const q = b.live.find(x => x.number === Number(req.query.n));
    if (q) return res.redirect(302, `${b.base}/q/${q.number}`);
    res.status(404).send(layout('No such question', `${bankNav(b, { here: 'Go to a question' })}<h1>No question with that number</h1><p>There are ${b.live.length} questions, up to ${pad(b.live.at(-1)?.number || 0)}.</p>`));
  }));

  // One at a time, in number order. Questions put off for later come round last.
  app.get('/ask/:token/next', h(async (req, res) => {
    const b = await bank(req.params.token);
    if (!b) return notFound(res);
    const f = { ...clean(req.query), state: '' }, all = pick(b.live, f), left = all.filter(q => !q.answered);
    const queue = [...left.filter(q => q.state === 'open'), ...left.filter(q => q.state === 'later')];
    const at = queue.findIndex(q => q.number === Number(req.query.after));
    const q = queue[at + 1] || queue[0], keep = { topic: f.topic, tag: f.tag };
    const nav = bankNav(b, { next: !f.topic && !f.tag, topic: f.topic, tag: f.tag, here: `One by one: ${name(f)}` });
    if (!q) return res.send(layout('All answered', `${nav}<h1>All answered</h1><p>Nothing left here. Thank you! <a href="${b.base}">Pick another topic</a></p>`));
    const following = queue[(queue.indexOf(q) + 1) % queue.length];
    res.send(layout(`Question ${pad(q.number)}`, `${nav}${savedNote(req)}
<p>${bar(done(all), all.length)} ${done(all)} of ${all.length} answered</p>
${form(b, [q], url('', '/next', keep), `${following !== q ? `<a href="${url(b.base, '/next', { ...keep, after: q.number })}">Skip</a>` : ''}
<button name="later" value="${q.id}" class="quiet">Later</button> <button>Save and next</button>`)}`));
  }));

  app.post('/ask/:token/save', h(async (req, res) => {
    const b = await bank(req.params.token);
    if (!b) return notFound(res);
    const client = await pool.connect();
    let saved = 0;
    try {
      await client.query('BEGIN');
      for (const q of b.all) {
        if (!(`r_${q.id}` in req.body)) continue; // not on the page that was sent
        const text = String(req.body[`t_${q.id}`] || '').trim().slice(0, 4000);
        let choice = req.body.later === String(q.id) ? 'Later' : req.body[`c_${q.id}`];
        // The question may have been reworded since the page was opened: keep the
        // answer, with the wording it was given to.
        const { rows: [seen] } = await client.query('SELECT revision, options FROM question_revisions WHERE question_id = $1 AND revision = $2',
          [q.id, Number(req.body[`r_${q.id}`]) || 0]);
        if (!seen) continue;
        if (![...seen.options.map(o => o.label), 'Other', 'Later'].includes(choice)) choice = null;
        if (!choice && text && text !== (q.text || '')) choice = 'Other';
        if (!choice || (choice === q.choice && text === (q.text || ''))) continue;
        await client.query('INSERT INTO answers (question_id, choice, text, question_revision) VALUES ($1, $2, $3, $4)', [q.id, choice, text, seen.revision]);
        saved++;
      }
      await client.query('COMMIT');
    } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
    const back = /^\/(batch\/\d+|q\/\d+|list(\?.*)?|next(\?.*)?)$/.test(req.body.back) ? req.body.back : '';
    const after = back.startsWith('/next') && !saved ? '' : saved ? 'saved=1' : '';
    res.redirect(303, `${b.base}${back}${after ? (back.includes('?') ? '&' : '?') + after : ''}`);
  }));

  // Pages opened before this version posted to the set's own link.
  app.post('/ask/:token', (req, res) => res.redirect(303, `/ask/${encodeURIComponent(req.params.token)}`));
};

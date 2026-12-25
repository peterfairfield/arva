// Load the question files in seed/sets into the database.
//   node scripts/load-questions.js            check and load every file
//   node scripts/load-questions.js --check    check the files only (no database)
// A question that has a real answer keeps the wording it was answered in: to go
// further, write a new question. Any other question can be edited in its file and
// loaded again. That adds a revision, and `note` tells the expert what changed.
// Set `"retired": "reason"` on a question to stop asking it.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'seed/sets');
const TOPICS = ['Elves and Tyr Aura', 'War of Naming', 'Targolids', 'Gods and Churches', 'Selene and the Knackers',
  'Messian and the Glass Sea', 'The North and the Drowned Throne', 'Palim and Exile', "Kal K'thon", 'Peoples and Lands'];
const pad = n => String(n).padStart(6, '0');

const sets = fs.readdirSync(DIR).filter(f => f.endsWith('.json')).sort()
  .map(f => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')));

function check() {
  const errs = [], all = sets.flatMap(s => s.questions), nums = all.map(q => q.number);
  nums.forEach((n, i) => { if (n !== i + 1) errs.push(`position ${i + 1} has number ${n}: numbers must run without gaps, in file order`); });
  for (const q of all) {
    const bad = m => errs.push(`${pad(q.number)}: ${m}`);
    if (!TOPICS.includes(q.topic)) bad(`unknown topic "${q.topic}"`);
    if (!q.tags?.length) bad('no tags');
    const labels = (q.options || []).map(o => o.label);
    if (labels.length < 2 || new Set(labels).size !== labels.length) bad('needs two or more different options');
    if (labels.some(l => l === 'Other' || l === 'Later')) bad('the site adds Other and Later itself');
    for (const n of q.after || []) if (!nums.includes(n) || n === q.number) bad(`"after" names ${n}`);
    const links = [...`${q.question} ${q.context}`.matchAll(/\]\((\/[^)\s]+)\)/g)].map(m => m[1]);
    for (const l of ['/' + q.target, ...links]) if (!fs.existsSync(path.join(ROOT, l))) bad(`no such page ${l}`);
  }
  return errs;
}

async function load() {
  const { Client } = require('pg');
  const c = new Client({ connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL });
  await c.connect();
  const count = { added: 0, revised: 0, same: 0 }, refused = [];
  await c.query('BEGIN');
  for (const set of sets) {
    const token = () => crypto.randomBytes(24).toString('base64url');
    await c.query('INSERT INTO experts (name, token) VALUES ($1, $2) ON CONFLICT DO NOTHING', [set.expert, token()]);
    const { rows: [s] } = await c.query(
      `INSERT INTO question_sets (slug, token, title, expert, intro) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (slug) DO UPDATE SET title = EXCLUDED.title, intro = EXCLUDED.intro RETURNING id`,
      [set.slug, token(), set.title, set.expert, set.intro || '']);
    for (const [i, q] of set.questions.entries()) {
      const options = JSON.stringify(q.options), context = q.context || '';
      // Lock the row so an answer can't arrive between the check and the update.
      const { rows: [old] } = await c.query(
        `SELECT q.*, q.question = $3 AND q.context = $4 AND q.options = $5::jsonb AS same,
                EXISTS (SELECT 1 FROM answers a WHERE a.question_id = q.id AND a.choice <> 'Later') AS answered
         FROM questions q WHERE set_id = $1 AND position = $2 FOR UPDATE`, [s.id, i + 1, q.question, context, options]);
      let id = old?.id, revision = old?.revision || 1;
      if (!old) {
        ({ rows: [{ id }] } = await c.query(
          `INSERT INTO questions (set_id, position, seed_id, topic, question, context, options) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
          [s.id, i + 1, q.seed_id || null, q.topic, q.question, context, options]));
        count.added++;
      } else if (old.same) count.same++;
      else if (old.answered) refused.push(q.number);
      else {
        revision++;
        await c.query('UPDATE questions SET question = $2, context = $3, options = $4, revision = $5, note = $6 WHERE id = $1',
          [id, q.question, context, options, revision, q.note || '']);
        count.revised++;
      }
      if (!old || revision !== old.revision) await c.query(
        `INSERT INTO question_revisions (question_id, revision, question, context, options, note) VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, revision, q.question, context, options, q.note || '']);
      await c.query('UPDATE questions SET number = $2, topic = $3, tags = $4, after_nums = $5, target = $6, retired = $7 WHERE id = $1',
        [id, q.number, q.topic, q.tags, q.after || [], q.target, q.retired || null]);
    }
  }
  await c.query('COMMIT');
  const { rows } = await c.query('SELECT name, token FROM experts ORDER BY name');
  await c.end();
  console.log(`${count.added} added, ${count.revised} revised, ${count.same} unchanged`);
  if (refused.length) console.log(`NOT changed, already answered: ${refused.map(pad).join(', ')}. Restore their wording in the file and ask a new question instead.`);
  for (const e of rows) console.log(`${e.name}: ${process.env.SITE_URL || 'http://localhost:8080'}/ask/${e.token}`);
}

const errs = check();
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
console.log(`${sets.flatMap(s => s.questions).length} questions in ${sets.length} files: ok`);
if (!process.argv.includes('--check')) load().catch(e => { console.error(e.message); process.exit(1); });

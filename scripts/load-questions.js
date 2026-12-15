// Load a question set from seed/sets/<slug>.json into the database and print
// its private answer link. Re-running for the same slug updates the wording of
// questions that have no answers yet and keeps the same link.
//   node scripts/load-questions.js seed/sets/bolverk-001.json
const fs = require('fs');
const crypto = require('crypto');
const { Client } = require('pg');

(async () => {
  const file = process.argv[2];
  if (!file) throw new Error('usage: load-questions.js seed/sets/<slug>.json');
  const set = JSON.parse(fs.readFileSync(file, 'utf8'));
  const c = new Client({ connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL });
  await c.connect();
  await c.query('BEGIN');
  const token = crypto.randomBytes(18).toString('base64url');
  const { rows: [s] } = await c.query(
    `INSERT INTO question_sets (slug, token, title, expert, intro) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (slug) DO UPDATE SET title = EXCLUDED.title, intro = EXCLUDED.intro
     RETURNING id, token`, [set.slug, token, set.title, set.expert, set.intro || '']);
  let added = 0, kept = 0;
  for (const [i, q] of set.questions.entries()) {
    const r = await c.query(
      `INSERT INTO questions (set_id, position, seed_id, topic, question, context, options, target)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (set_id, position) DO UPDATE SET seed_id = EXCLUDED.seed_id, topic = EXCLUDED.topic,
         question = EXCLUDED.question, context = EXCLUDED.context, options = EXCLUDED.options, target = EXCLUDED.target
       WHERE NOT EXISTS (SELECT 1 FROM answers a WHERE a.question_id = questions.id)
       RETURNING id`,
      [s.id, i + 1, q.seed_id || null, q.topic, q.question, q.context || '', JSON.stringify(q.options || []), q.target || null]);
    r.rowCount ? added++ : kept++;
  }
  await c.query('COMMIT');
  await c.end();
  const base = process.env.SITE_URL || 'http://localhost:8080';
  console.log(`${set.slug}: ${added} written, ${kept} kept (already answered)`);
  console.log(`link: ${base}/ask/${s.token}`);
})().catch(e => { console.error(e.message); process.exit(1); });

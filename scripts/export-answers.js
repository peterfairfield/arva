// Export answers not yet folded into the wiki. Prints them as JSON lines (one
// per answered question, latest answer only) for the nightly Seed Machine run.
//   node scripts/export-answers.js > answers.jsonl        list pending answers
//   node scripts/export-answers.js --mark answers.jsonl   after the .md pages are updated,
//                                                         mark exactly those answers synced
const { Client } = require('pg');

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL });
  await c.connect();
  const markAt = process.argv.indexOf('--mark');
  if (markAt > 0) {
    // Mark the exported answer and any older ones on the same question. An answer
    // that arrived after the export has a higher id and stays pending.
    const lines = require('fs').readFileSync(process.argv[markAt + 1], 'utf8').split('\n').filter(Boolean).map(JSON.parse);
    for (const r of lines)
      await c.query('UPDATE answers SET synced_at = now() WHERE question_id = $1 AND id <= $2 AND synced_at IS NULL', [r.question_id, r.answer_id]);
    console.error(`marked ${lines.length} answer(s) synced`);
    return c.end();
  }
  const { rows } = await c.query(`
    SELECT DISTINCT ON (q.id) a.id AS answer_id, q.id AS question_id, s.slug, s.expert, q.seed_id, q.topic, q.target,
           q.question, q.options, a.choice, a.text, a.answered_at
    FROM answers a JOIN questions q ON q.id = a.question_id JOIN question_sets s ON s.id = q.set_id
    WHERE a.synced_at IS NULL
    ORDER BY q.id, a.answered_at DESC`);
  // "Later" means skipped: not exported, not marked, so the question stays open.
  const pending = rows.filter(r => r.choice !== 'Later');
  for (const r of pending) console.log(JSON.stringify(r));
  if (!pending.length) console.error('no pending answers');
  await c.end();
})().catch(e => { console.error(e.message); process.exit(1); });

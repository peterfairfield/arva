// List the open questions that new answers may have changed. Run it after
// exporting and before marking answers synced.
//   node scripts/review-questions.js            answers not yet folded in
//   node scripts/review-questions.js 21 24      these question numbers
// A question is listed when its "after" names an answered question, or (weaker)
// when it feeds the same page. Then edit it in seed/sets, retire it, or leave it.
const { Client } = require('pg');
const pad = n => String(n).padStart(6, '0');

(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL });
  await c.connect();
  const given = process.argv.slice(2).map(Number);
  const { rows: news } = await c.query(
    `SELECT DISTINCT ON (q.id) q.number, q.target, q.question, a.choice, a.text FROM questions q JOIN answers a ON a.question_id = q.id
     WHERE CASE WHEN $1::int[] = '{}' THEN a.synced_at IS NULL ELSE q.number = ANY($1) END
     ORDER BY q.id, a.answered_at DESC, a.id DESC`, [given]);
  const answers = news.filter(a => a.choice !== 'Later');
  const { rows: open } = await c.query(
    `SELECT number, target, question, options, after_nums FROM questions q WHERE retired IS NULL
       AND NOT EXISTS (SELECT 1 FROM answers a WHERE a.question_id = q.id AND a.choice <> 'Later') ORDER BY number`);
  await c.end();
  if (!answers.length) return console.log('no new answers');
  let found = 0;
  for (const q of open) {
    const direct = answers.filter(a => q.after_nums.includes(a.number));
    const page = answers.filter(a => a.target === q.target && !direct.includes(a));
    if (!direct.length && !page.length) continue;
    found++;
    console.log(`\n${pad(q.number)}  ${q.question}\n        options: ${q.options.map(o => o.label).join(' | ')}`);
    for (const [why, list] of [['follows from', direct], ['same page as', page]])
      for (const a of list) console.log(`        ${why} ${pad(a.number)}: ${a.choice}${a.text ? ` - ${a.text}` : ''}`);
  }
  console.log(`\n${found} open question(s) to check against ${answers.length} answer(s)`);
})().catch(e => { console.error(e.message); process.exit(1); });

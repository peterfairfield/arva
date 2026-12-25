// Copy exported answers into seed/seeds.jsonl. No model needed.
//   node scripts/record-answers.js answers.jsonl
// A queued seed is replaced in place. Any other answer gets the next free id,
// because an id reserved when a set was written may have been used since.
// Safe to re-run: `ref` (set slug + question id) finds an answer already recorded.
const fs = require('fs');
const FILE = 'seed/seeds.jsonl';

const lines = fs.readFileSync(FILE, 'utf8').split('\n').filter(Boolean); // untouched seeds keep their exact line
const seeds = lines.map(l => JSON.parse(l));
const answers = fs.readFileSync(process.argv[2], 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
let next = Math.max(...seeds.map(s => Number(s.id.slice(5)))) + 1;

for (const a of answers) {
  const ref = `${a.slug}/${a.question_id}`;
  const done = seeds.findIndex(s => s.ref === ref);
  const queued = seeds.findIndex(s => s.id === a.seed_id && s.status === 'queued');
  const at = done >= 0 ? done : queued;
  if (done >= 0 && seeds[done].answer_id === a.answer_id) { console.log(`${seeds[done].id}  (already recorded)  ${a.target}`); continue; }
  const old = at >= 0 ? seeds[at] : {};
  const seed = {
    id: old.id || `seed-${String(next++).padStart(4, '0')}`, number: a.number,
    ts: old.ts || a.answered_at, topic: a.tags?.[0] || a.topic, target: a.target, kind: 'choice',
    question: a.question, options: a.options.map(o => o.label),
    choice: a.choice, answer: a.text || a.choice, expert: a.expert,
    evidence: [a.target], status: 'new', answered_ts: a.answered_at, ref, answer_id: a.answer_id,
  };
  const i = at >= 0 ? at : seeds.length;
  seeds[i] = seed;
  lines[i] = JSON.stringify(seed);
  console.log(`${seed.id}  question ${a.number}  ${seed.topic}  ${a.target}`);
}
fs.writeFileSync(FILE, lines.join('\n') + '\n');

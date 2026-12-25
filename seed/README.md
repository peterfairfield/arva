# Seed Machine

Loop: **mine** the wiki for a topic, find what's thin or missing, **ask** an expert
(open question or multiple choice), **record** the answer as a seed, then **flesh out**
pages from wiki text + seeds. Bolverk answers on the site; [BATCHES.md](BATCHES.md) is the runbook.

- `mine.py "Name"`: list every sentence in the wiki that mentions a name.
- `seeds.jsonl`: one JSON object per answered question (append-only).

Seed record:

| field | meaning |
|---|---|
| `id` | `seed-0001`… |
| `ts` | ISO time answered |
| `topic` | entity the question is about (`Tetrarch`) |
| `target` | page it feeds (`p/the_tetrarch.md`) |
| `kind` | `choice` or `open` |
| `question` | as asked |
| `options` | choices offered (empty for open) |
| `answer` | expert's answer, verbatim |
| `expert` | who answered |
| `evidence` | wiki pages the question was built from |
| `number` | question number, for answers given on the site |
| `status` | `new` → `used` once written into a page; `queued` when it needs another expert; `redacted` when real-life details were removed |
| `queue_for` | expert a queued question waits for (`Bolverk`) |

## Asking

- Every multiple-choice question also offers **QFB: Queue for Bolverk**. Choosing it records the seed as `queued` with `queue_for: Bolverk`.
- Questions for players' own characters go to whoever knows them; if the person asked didn't play with that PC, queue it.
- When 20 questions are queued for an expert, send them as one batch.
- Never record real-life details about players in seeds.

## Canon

Bolverk's answers are canon. Where one contradicts an older page, correct the page, cite the seed, and keep the old reading in a note that starts "Derivative witness:". For example:

> *Derivative witness: this glossary used to call it "an ice diamond of incredible size".*

A derivative witness is an account that is no longer the authority: an old page, an in-world document such as the Abbot's timeline, or an earlier answer. If two of Bolverk's own answers disagree, the later one stands; ask him when it isn't clear what he meant.

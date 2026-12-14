# Seed Machine (local prototype)

Loop: **mine** the wiki for a topic, find what's thin or missing, **ask** an expert
(open question or multiple choice), **record** the answer as a seed, then **flesh out**
pages from wiki text + seeds. Later: web frontend + Neon Postgres; for now, files.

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
| `status` | `new` → `used` once written into a page; `queued` when it needs another expert; `redacted` when real-life details were removed |
| `queue_for` | expert a queued question waits for (`Bolverk`) |

## Asking

- Every multiple-choice question also offers **QFB: Queue for Bolverk**. Choosing it records the seed as `queued` with `queue_for: Bolverk`.
- Questions for players' own characters go to whoever knows them; if the person asked didn't play with that PC, queue it.
- When 20 questions are queued for an expert, send them as one batch.
- Never record real-life details about players in seeds.

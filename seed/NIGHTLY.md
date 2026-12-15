# Seed Machine: nightly run

What the nightly Claude task does with this repo, each night. It needs `DATABASE_URL` (or `DATABASE_URL_UNPOOLED`) for the Neon project `arva` in its environment, and `SITE_URL=https://arva-347027470631.us-east4.run.app` so the printed links point at the live site.

1. `npm ci`, then `node scripts/export-answers.js > /tmp/answers.jsonl`. If there are no answers, skip to step 5.
2. For each answer, append a line to `seed/seeds.jsonl`:
   - Reuse the question's `seed_id`. For a seed that was queued, replace its line: set `answer` to the expert's words, `status` to `used`, `expert` to the set's expert (e.g. `Bolverk`), and `answered_ts`.
   - Record `choice` and `text` faithfully. Quote the expert verbatim where the page uses their words. Mark anything you infer as inference.
3. Fold each answer into its `target` page and any other page it touches, citing *(seed-NNNN)*. Follow the content rules in the project memory and README:
   - no copied lyrics or rulebook text;
   - no real-life details about the players or the author;
   - players' real names stay out.
4. Rebuild the README (`python3 .github/build_readme.py`), then run the link check. Open a pull request titled `Seed Machine: answers from <expert> (<date>)`. After the PR is opened, run `node scripts/export-answers.js --mark /tmp/answers.jsonl`.
5. Write the next set when the open set is at least half answered, or older than 7 days:
   - Twenty questions in `seed/sets/<expert>-NNN.json`, in the same shape as `bolverk-001.json`.
   - Take unanswered and "Later" questions first, then new gaps found by mining the pages (`seed/mine.py`).
   - Give each question 3 options plus context with links. The site adds "Other" and "Later" itself.
   - New seed ids continue from the highest in `seeds.jsonl`.
   - Load the set with `node scripts/load-questions.js seed/sets/<file>.json`, include it in the PR, and put the printed link in the PR body. Never put the link in the repo.

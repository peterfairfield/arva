# Seed Machine: nightly run

What the nightly Claude task does with this repo, each night. It needs `DATABASE_URL` (or `DATABASE_URL_UNPOOLED`) for the Neon project `arva` in its environment, and `SITE_URL=https://arva-347027470631.us-east4.run.app` so the printed links point at the live site.

1. `npm ci`, then `node scripts/export-answers.js > /tmp/answers.jsonl`. If there are no answers, skip to step 5.
2. Run `node scripts/record-answers.js /tmp/answers.jsonl`. It writes each answer to `seed/seeds.jsonl` with status `new`, and prints the seed id to cite and the target page. Do not edit ids by hand.
3. Fold each answer into its `target` page and any other page it touches, citing *(seed-NNNN)*, then set those seeds to `used`. Quote the expert verbatim where the page uses their words. Mark anything you infer as inference, and where an answer conflicts with a page, keep both and add an open question. Follow the content rules in the project memory and README:
   - no copied lyrics or rulebook text;
   - no real-life details about the players or the author;
   - players' real names stay out.
4. Rebuild the README (`python3 .github/build_readme.py`), then run the link check. Open a pull request titled `Seed Machine: answers from <expert> (<date>)`. After the PR is opened, run `node scripts/export-answers.js --mark /tmp/answers.jsonl`.
5. Write the next set when the open set is at least half answered, or older than 7 days:
   - Twenty questions in `seed/sets/<expert>-NNN.json`, in the same shape as `bolverk-001.json`.
   - Take unanswered and "Later" questions first, then new gaps found by mining the pages (`seed/mine.py`).
   - Give each question 3 options plus context with links. The site adds "Other" and "Later" itself.
   - Leave `seed_id` out, except on a question carried over from a queued seed. Ids are given when the answer is recorded.
   - Load the set with `node scripts/load-questions.js seed/sets/<file>.json`, include it in the PR, and put the printed link in the PR body. Never put the link in the repo.
6. The live site shows the pages as they were at the last deploy. After the pull request is merged, run `npm run deploy`.

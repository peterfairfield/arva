# Seed Machine: question batches

Bolverk answers on the site, through one private link. The answers are folded into the wiki by hand, in a working session: nothing runs on a schedule. The scripts read `DATABASE_URL` from `.env`.

Every question has a permanent number (000001, 000002…), one topic, tags, and a target page. The files in `seed/sets` are the source, 20 questions to a file, numbered in file order. The site shows them in batches of 20, by topic, by tag, or one at a time.

## Folding in answers

1. `npm run -s answers:export > /tmp/answers.jsonl` writes the new answers. If `older_wording` is true, the question was reworded after the expert answered; the line shows the wording they saw.
2. `npm run answers:record /tmp/answers.jsonl` copies them to `seeds.jsonl` with status `new`, and prints the seed ids to cite.
3. Fold each answer into its target page and every other page it touches, citing *(seed-NNNN)*, then set the seed to `used`.
   - Bolverk's answers are canon. Correct the older page and add a "Derivative witness" note ([README](README.md#canon)).
   - Mark anything you infer as inference.
   - No copied lyrics or rulebook text, no real-life details, no players' real names.
4. `npm run questions:review` lists the open questions those answers may have changed. Go through them (next section).
5. `python3 .github/build_readme.py`, then check the links and commit.
6. `npm run answers:mark /tmp/answers.jsonl` marks exactly those answers as folded in. Do this after step 4, which looks at unmarked answers.
7. After the merge: `npm run questions:load`, then `npm run deploy`.

## When an answer changes a question

| The open question | Do this in its `seed/sets` file |
|---|---|
| rests on something now corrected | edit the wording, context or options, and set `note` to one line saying why |
| has been answered along the way | set `"retired": "answered by 000021"` |
| is still good | nothing |
| was already answered, but you need more | write a new question with `after` naming the old one |

Then `npm run questions:load`. A changed question gets a new revision and a "Reworded" note on the site, and if the expert had put it off it comes round again. The loader refuses to change a question that has an answer. Old wordings are kept in `question_revisions`.

`after` lists the question numbers whose answers could change this one. Fill it in when writing a question: it is what `questions:review` goes by.

## Writing a batch

Add `seed/sets/bolverk-NNN.json` with the next 20 numbers. Find gaps in the pages' open questions and with `mine.py`. Give each question three options and context with page links; the site adds "Other" and "Later". Reuse topics (listed in `scripts/load-questions.js`) and existing tags. Leave `seed_id` out unless the question was already queued as a seed. Run `npm run questions:check`.

The loader prints the private link. Never put it in the repo.

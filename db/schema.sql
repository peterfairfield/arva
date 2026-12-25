-- Arva Seed Machine: question sets for experts, and their answers.
-- Apply with `npm run db:migrate` (uses DATABASE_URL_UNPOOLED when set).

CREATE TABLE IF NOT EXISTS question_sets (
  id          serial PRIMARY KEY,
  slug        text UNIQUE NOT NULL,          -- e.g. 'bolverk-001'
  token       text UNIQUE NOT NULL,          -- unguessable link token
  title       text NOT NULL,
  expert      text NOT NULL,                 -- e.g. 'Bolverk'
  intro       text NOT NULL DEFAULT '',
  status      text NOT NULL DEFAULT 'open',  -- open | closed | synced
  created_at  timestamptz NOT NULL DEFAULT now(),
  synced_at   timestamptz
);

CREATE TABLE IF NOT EXISTS questions (
  id          serial PRIMARY KEY,
  set_id      integer NOT NULL REFERENCES question_sets(id) ON DELETE CASCADE,
  position    integer NOT NULL,
  seed_id     text,                          -- matching id in seed/seeds.jsonl
  topic       text NOT NULL,
  question    text NOT NULL,
  context     text NOT NULL DEFAULT '',      -- what the wiki already says
  options     jsonb NOT NULL DEFAULT '[]',   -- [{label, description}]
  target      text,                          -- repo page the answer feeds
  UNIQUE (set_id, position)
);

CREATE TABLE IF NOT EXISTS answers (
  id           serial PRIMARY KEY,
  question_id  integer NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  choice       text,                         -- an option label, 'Other', or 'Later'
  text         text NOT NULL DEFAULT '',     -- free text in the expert's words
  answered_at  timestamptz NOT NULL DEFAULT now(),
  synced_at    timestamptz                   -- set when folded into the .md pages
);
CREATE INDEX IF NOT EXISTS answers_question_idx ON answers (question_id, answered_at DESC);

-- Question bank: every question has a permanent number (000001...), one topic for
-- browsing and any number of tags. Batches are runs of 20 numbers.
ALTER TABLE questions ADD COLUMN IF NOT EXISTS number     integer;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS tags       text[]  NOT NULL DEFAULT '{}';
ALTER TABLE questions ADD COLUMN IF NOT EXISTS after_nums integer[] NOT NULL DEFAULT '{}';  -- answers that may change this question
ALTER TABLE questions ADD COLUMN IF NOT EXISTS revision   integer NOT NULL DEFAULT 1;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS note       text    NOT NULL DEFAULT '';      -- why it was last revised, shown to the expert
ALTER TABLE questions ADD COLUMN IF NOT EXISTS retired    text;                             -- reason, when no longer asked
CREATE UNIQUE INDEX IF NOT EXISTS questions_number_idx ON questions (number);

-- Every wording a question has had, so an answer can be read against the one it was given to.
CREATE TABLE IF NOT EXISTS question_revisions (
  question_id  integer NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  revision     integer NOT NULL,
  question     text NOT NULL,
  context      text NOT NULL,
  options      jsonb NOT NULL,
  note         text NOT NULL DEFAULT '',
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (question_id, revision)
);
INSERT INTO question_revisions (question_id, revision, question, context, options)
  SELECT id, revision, question, context, options FROM questions ON CONFLICT DO NOTHING;
ALTER TABLE answers ADD COLUMN IF NOT EXISTS question_revision integer NOT NULL DEFAULT 1;

-- One private link per expert, covering every batch. Old per-set links redirect to it.
CREATE TABLE IF NOT EXISTS experts (
  name   text PRIMARY KEY,
  token  text UNIQUE NOT NULL
);
INSERT INTO experts (name, token)
  SELECT expert, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') FROM (SELECT DISTINCT expert FROM question_sets) e
  ON CONFLICT DO NOTHING;

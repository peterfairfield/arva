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

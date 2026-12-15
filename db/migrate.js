// Apply db/schema.sql. Uses the direct (unpooled) URL when available.
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

(async () => {
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) throw new Error('Set DATABASE_URL (and ideally DATABASE_URL_UNPOOLED) first.');
  const c = new Client({ connectionString: url });
  await c.connect();
  await c.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  await c.end();
  console.log('schema applied');
})().catch(e => { console.error(e.message); process.exit(1); });

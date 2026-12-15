// Shared pg pool (pooled DATABASE_URL). Null when no database is configured,
// so the wiki pages still work without one.
const { Pool } = require('pg');

const pool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL, max: 5 })
  : null;

module.exports = { pool };

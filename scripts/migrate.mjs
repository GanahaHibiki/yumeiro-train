import pg from 'pg';
import { readFile } from 'node:fs/promises';
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const client = await pool.connect();
try {
  await client.query('BEGIN');
  await client.query("SELECT pg_advisory_xact_lock(472641)");
  await client.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
  const locations = JSON.parse(await readFile(new URL('./locations.json', import.meta.url), 'utf8'));
  for (const location of locations) await client.query('INSERT INTO locations(id,data) VALUES($1,$2::jsonb) ON CONFLICT(id) DO UPDATE SET data=excluded.data', [location.id, JSON.stringify(location)]);
  await client.query("INSERT INTO schema_migrations(version) VALUES('001') ON CONFLICT DO NOTHING");
  await client.query('COMMIT');
  console.log('Schema 001 and built-in location catalogue ready.');
} catch (error) { await client.query('ROLLBACK'); console.error('Migration failed; check database connectivity and permissions.'); process.exitCode = 1; }
finally { client.release(); await pool.end(); }

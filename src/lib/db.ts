import { Pool, type PoolClient } from 'pg';
import { requireDatabaseUrl } from './database-errors';
const globalDb = globalThis as unknown as { pool?: Pool };
export function db() { const connectionString = requireDatabaseUrl(process.env.DATABASE_URL); return globalDb.pool ??= new Pool({ connectionString, max: 10, connectionTimeoutMillis: 5000, statement_timeout: 15000 }); }
export async function transaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> { const c = await db().connect(); try { await c.query('BEGIN'); const result = await fn(c); await c.query('COMMIT'); return result; } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); } }

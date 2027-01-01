import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { hashPassword } from './password.mjs';
const username = process.env.APP_USER_NAME;
const password = process.env.APP_USER_PASSWORD;
if (!process.env.DATABASE_URL || !username || !/^[A-Za-z0-9_.-]{3,64}$/.test(username) || !password || password.length < 12 || password.length > 200) { console.error('Set DATABASE_URL, APP_USER_NAME (3–64 letters/digits/_.-), APP_USER_PASSWORD (12–200 characters).'); process.exit(1); }
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try { await pool.query('INSERT INTO users(id,username,password_hash) VALUES($1,$2,$3)', [randomUUID(), username, hashPassword(password)]); console.log('Personal account created. No public registration is enabled.'); }
catch { console.error('Account creation failed; username may already exist or database is unavailable.'); process.exitCode = 1; }
finally { await pool.end(); }

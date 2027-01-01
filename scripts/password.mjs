import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
export function hashPassword(password) { const salt = randomBytes(16).toString('hex'); const hash = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex'); return `${salt}:${hash}`; }
export function verifyPassword(password, saved) { const [salt, hash] = saved.split(':'); if (!salt || !hash) return false; const actual = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }); const expected = Buffer.from(hash, 'hex'); return expected.length === actual.length && timingSafeEqual(expected, actual); }
export const tokenHash = token => createHash('sha256').update(token).digest('hex');

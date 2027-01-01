import test from 'node:test';
import assert from 'node:assert/strict';
import { databaseFailure, requireDatabaseUrl } from '../src/lib/database-errors.ts';
import { AppError } from '../src/lib/domain.ts';

test('missing database configuration has an actionable safe 503', () => {
  for (const value of [undefined, null, '', '  ']) assert.throws(() => requireDatabaseUrl(value), (error: unknown) => error instanceof AppError && error.status === 503 && error.code === 'DB_NOT_CONFIGURED');
});
test('connection URL validation accepts PostgreSQL but never echoes invalid secret text', () => {
  const valid = 'postgresql://dev:sample-private-password@127.0.0.1:5433/dev';
  assert.equal(requireDatabaseUrl(valid), valid);
  assert.equal(requireDatabaseUrl('postgres://127.0.0.1/dev'), 'postgres://127.0.0.1/dev');
  for (const value of ['https://dev:private-secret@host/db', 'private-secret-not-a-url']) assert.throws(() => requireDatabaseUrl(value), (error: unknown) => error instanceof AppError && error.code === 'DB_INVALID_CONFIGURATION' && !error.message.includes('private-secret'));
});
test('database failures map to fixed codes without leaking driver details', () => {
  const cases = { '28P01': 'DB_AUTHENTICATION_FAILED', '28000': 'DB_AUTHENTICATION_FAILED', '3D000': 'DB_DATABASE_NOT_FOUND', '42P01': 'DB_SCHEMA_MISSING', '3F000': 'DB_SCHEMA_MISSING', ECONNREFUSED: 'DB_UNAVAILABLE', ECONNRESET: 'DB_UNAVAILABLE', ETIMEDOUT: 'DB_UNAVAILABLE', ENOTFOUND: 'DB_UNAVAILABLE', '57P03': 'DB_UNAVAILABLE', '57014': 'DB_UNAVAILABLE' };
  for (const [code, expected] of Object.entries(cases)) {
    const result = databaseFailure({ code, message: 'private-secret SQL hostname username password' });
    assert.equal(result?.code, expected); assert.equal(result?.status, 503); assert.ok(!result!.message.includes('private-secret'));
  }
});
test('unrelated unknown errors are not falsely diagnosed as database problems', () => {
  for (const error of [null, undefined, 'error', new Error('private-secret'), { code: 'OTHER' }, { code: 123 }]) assert.equal(databaseFailure(error), null);
});

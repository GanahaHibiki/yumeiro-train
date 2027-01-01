import { randomBytes } from 'node:crypto';
import { mkdir, open, chmod, lstat, readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const credential = resolve(root, 'data/local-postgres/password');
const volume = 'yumeiro-train-local-postgres-data';
const env = { ...process.env, COMPOSE_DISABLE_ENV_FILE: '1' };
const base = ['compose', '-p', 'yumeiro-train-local', '-f', 'compose.local.yaml'];
function run(command, args, options = {}) { const result = spawnSync(command, args, { cwd: root, env, encoding: 'utf8', ...options }); if (result.error || result.status !== 0) throw new Error(`Command failed: ${command} ${args[0] ?? ''} (exit ${result.status ?? 'unknown'})`); return result.stdout?.trim() ?? ''; }
function docker(args, options = {}) { return run('docker', args, options); }
function compose(args, options = {}) { return docker([...base, ...args], options); }
function guardLocalDocker() { if (process.env.DOCKER_HOST && !/^(unix:|npipe:)/.test(process.env.DOCKER_HOST)) throw new Error('Refusing a remote DOCKER_HOST; only the local engine is authorized.'); const context = docker(['context', 'show']); const endpoint = docker(['context', 'inspect', context, '--format', '{{.Endpoints.docker.Host}}']); if (!/^(unix:|npipe:)/.test(endpoint)) throw new Error('Refusing a remote Docker context.'); docker(['info', '--format', '{{.OSType}}/{{.Architecture}}']); }
async function prepareCredential() { const directory = resolve(root, 'data/local-postgres'); await mkdir(directory, { recursive: true, mode: 0o700 }); if ((await lstat(directory)).isSymbolicLink()) throw new Error('Refusing a symlinked credential directory.'); await chmod(directory, 0o700); let exists = true; try { const info = await lstat(credential); if (info.isSymbolicLink() || !info.isFile()) throw new Error('Credential path must be a regular private file.'); } catch (error) { if (error.code === 'ENOENT') exists = false; else throw error; }
  if (!exists) { const old = spawnSync('docker', ['volume', 'inspect', volume], { cwd: root, env, stdio: 'ignore' }); if (old.status === 0) throw new Error('An existing data volume has no credential file. Restore its credential; do not regenerate or delete data.'); const file = await open(credential, 'wx', 0o600); try { await file.writeFile(randomBytes(32).toString('hex') + '\n'); } finally { await file.close(); } }
  await chmod(credential, 0o600);
}
async function connectionString() { const info = await lstat(credential); if (!info.isFile() || info.isSymbolicLink()) throw new Error('Private credential file is unavailable.'); const password = (await readFile(credential, 'utf8')).trim(); if (!/^[a-f0-9]{64}$/.test(password)) throw new Error('Credential file has unexpected format; do not overwrite it.'); return `postgresql://yumeiro_dev:${password}@127.0.0.1:5433/yumeiro_dev`; }
async function connect() { const { default: pg } = await import('pg'); const client = new pg.Client({ connectionString: await connectionString(), connectionTimeoutMillis: 5000 }); await client.connect(); return client; }
const action = process.argv[2] ?? 'status';
try {
  if (action === 'up') { guardLocalDocker(); await prepareCredential(); compose(['config', '--quiet']); compose(['up', '-d', '--wait', '--wait-timeout', '120'], { stdio: 'inherit' }); console.log('Local PostgreSQL ready. DataGrip: 127.0.0.1:5433 / yumeiro_dev / user yumeiro_dev. Password is only in data/local-postgres/password.'); }
  else if (action === 'status') { guardLocalDocker(); compose(['ps'], { stdio: 'inherit' }); }
  else if (action === 'stop') { guardLocalDocker(); compose(['stop', 'postgres'], { stdio: 'inherit' }); console.log('Database stopped; data volume and credential retained.'); }
  else if (action === 'check') { const client = await connect(); try { const { rows } = await client.query('SELECT current_database() AS database, current_user AS username, version() AS version'); console.log(JSON.stringify(rows[0], null, 2)); const result = await client.query('SELECT 1 AS connection_test'); console.log(`Authenticated host TCP query: ${result.rows[0].connection_test === 1 ? 'PASS' : 'FAIL'}`); } finally { await client.end(); } }
  else if (['migrate', 'create-user', 'dev'].includes(action)) { const databaseUrl = await connectionString(); const childEnv = { ...env, DATABASE_URL: databaseUrl, APP_ORIGIN: 'http://localhost:3000', IMAGE_DIR: resolve(root, 'data/local-images') }; if (action === 'dev') run('npm', ['run', 'dev', '--', '--hostname', '127.0.0.1'], { env: childEnv, stdio: 'inherit' }); else run(process.execPath, [action === 'migrate' ? 'scripts/migrate.mjs' : 'scripts/create-user.mjs'], { env: childEnv, stdio: 'inherit' }); }
  else if (action === 'copy-password') { if (process.platform !== 'darwin') throw new Error('Clipboard command only supports macOS; view the private file locally instead.'); const url = new URL(await connectionString()); run('pbcopy', [], { input: decodeURIComponent(url.password), stdio: ['pipe', 'ignore', 'ignore'] }); console.log('Database password copied to the local clipboard; it was not printed. Clear clipboard after pasting into DataGrip.'); }
  else throw new Error('Use: node scripts/local-db.mjs up|status|stop|check|migrate|create-user|dev|copy-password');
} catch (error) { console.error(`Local database action failed: ${error.code ?? error.message ?? 'unknown error'}`); process.exitCode = 1; }

/**
 * Deploys from the owner's Mac with the owner's own `firebase` and `wrangler` sign-ins, so no deploy
 * credential is stored anywhere else and nothing needs paid CI:
 *
 *   bun run deploy [-- --config <file>]            checks, then the sample books, the page Worker, Hosting and the Firestore rules
 *   bun run deploy -- --dry-run [--config <file>]  checks and builds only
 *
 * Settings come from the deployment's deploy.config.json (scripts/deploy-config.ts), which stays
 * out of this repository. The Worker's secrets are set once with `wrangler secret put` and never
 * pass here. It deploys only a clean checkout of a commit that is on origin/main.
 */
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { configArg, loadConfig, workerName } from './deploy-config';

const { path: configPath, rest: args } = configArg(process.argv.slice(2));
const unknown = args.filter((a) => a !== '--dry-run');
if (unknown.length) {
  console.error(`unknown option ${unknown.join(' ')}; usage: bun run deploy [-- --dry-run] [--config <file>]`);
  process.exit(2);
}
const dry = args.includes('--dry-run');
const config = loadConfig(configPath);

/** Throws on failure, so `finally` blocks still clean up. */
function run(cmd: string[], env: Record<string, string> = {}) {
  console.log(`\n$ ${cmd.join(' ')}`);
  const r = Bun.spawnSync(cmd, { stdout: 'inherit', stderr: 'inherit', env: { ...process.env, ...env } });
  if (r.exitCode !== 0) throw new Error(`${cmd.join(' ')} failed (exit ${r.exitCode})`);
}

/**
 * The Drive picker's browser key, read from the project at build time so it is never committed:
 * the key named PICKER_KEY_NAME (README "Setting up"). It ships in the built app, as browser keys do.
 */
const PICKER_KEY_NAME = 'Story Shelf picker';
function pickerKey(project: string): string {
  const list = Bun.spawnSync(['gcloud', 'services', 'api-keys', 'list', '--project', project, `--filter=displayName="${PICKER_KEY_NAME}"`, '--format=value(name)']);
  const names = list.stdout.toString().trim().split('\n').filter(Boolean);
  if (list.exitCode !== 0 || names.length === 0) throw new Error(`no API key named "${PICKER_KEY_NAME}" in ${project} (README "Setting up")`);
  if (names.length > 1) throw new Error(`${names.length} API keys are named "${PICKER_KEY_NAME}" in ${project}; delete or rename all but one`);
  const name = names[0]!;
  const key = Bun.spawnSync(['gcloud', 'services', 'api-keys', 'get-key-string', name, '--format=value(keyString)']);
  const value = key.stdout.toString().trim();
  if (key.exitCode !== 0 || !value) throw new Error(`could not read the key string of ${name}`);
  return value;
}

/** The samples Worker's name: the deployment's, or samples/wrangler.toml's. */
function samplesName(): string {
  if (config.samplesWorkerName) return config.samplesWorkerName;
  const name = /^name\s*=\s*"([^"]+)"/m.exec(readFileSync('samples/wrangler.toml', 'utf8'))?.[1];
  if (!name) throw new Error('samples/wrangler.toml has no name');
  return name;
}

/**
 * Where the app finds the sample books, or '' with the demo off. Both Workers deploy to the same
 * Cloudflare account, so the samples Worker's workers.dev address follows the page Worker's.
 */
function samplesUrl(): string {
  if (!config.samples) return '';
  if (config.samplesUrl) return config.samplesUrl;
  const host = new URL(config.pagesUrl).hostname;
  if (!host.endsWith('.workers.dev')) throw new Error('set samplesUrl: the page Worker is not on workers.dev');
  return `https://${samplesName()}.${host.split('.').slice(1).join('.')}`;
}

if (!dry) {
  const status = Bun.spawnSync(['git', 'status', '--porcelain']).stdout.toString().trim();
  if (status) throw new Error('deploy from a clean checkout: commit or remove the changes first');
  if (Bun.spawnSync(['git', 'fetch', '--quiet', 'origin', 'main']).exitCode !== 0) throw new Error('git fetch origin main failed');
  if (Bun.spawnSync(['git', 'merge-base', '--is-ancestor', 'HEAD', 'origin/main']).exitCode !== 0) throw new Error('deploy a commit that is on origin/main');
}

run(['bun', 'run', 'lint']);
run(['bun', 'run', 'test']);
run(['bun', 'run', 'build'], {
  VITE_FIREBASE_PROJECT_ID: config.firebaseProjectId,
  VITE_FIREBASE_API_KEY: config.firebaseApiKey,
  VITE_FIREBASE_APP_ID: config.firebaseAppId,
  VITE_GOOGLE_CLIENT_ID: config.googleClientId,
  VITE_PICKER_API_KEY: pickerKey(config.firebaseProjectId),
  VITE_PAGES_URL: config.pagesUrl,
  VITE_CAST_APP_ID: config.castAppId ?? '',
  VITE_DEMO_URL: samplesUrl(),
  VITE_USE_EMULATORS: '0',
});
if (dry) process.exit(0);

// The sample books first, so the app never points at an edition the samples Worker lacks.
if (config.samples) {
  run(['bun', 'scripts/demo-bundle.ts', 'shelf']);
  run(['bunx', 'wrangler', 'deploy', '--config', 'samples/wrangler.toml', '--name', samplesName()]);
}

// Then the page Worker, so the app never asks it for something it does not answer yet.
const toml = readFileSync('worker/wrangler.toml', 'utf8')
  .replace(/^name\s*=\s*"[^"]*".*$/m, `name = ${JSON.stringify(workerName(config))}`)
  .replace('FIREBASE_PROJECT_ID = ""', `FIREBASE_PROJECT_ID = ${JSON.stringify(config.firebaseProjectId)}`)
  .replace('GOOGLE_CLIENT_ID = ""', `GOOGLE_CLIENT_ID = ${JSON.stringify(config.googleClientId)}`)
  .replace('APP_ORIGINS = ""', `APP_ORIGINS = ${JSON.stringify(config.appOrigins.join(' '))}`)
  .replace('id = ""', `id = ${JSON.stringify(config.kvNamespaceId)}`);
const path = 'worker/wrangler.deploy.toml';
writeFileSync(path, toml);
try {
  run(['bunx', 'wrangler', 'deploy', '--config', path]);
} finally {
  rmSync(path, { force: true });
}

run(['bunx', 'firebase', 'deploy', '--only', 'hosting,firestore:rules', '--project', config.firebaseProjectId, '--non-interactive']);

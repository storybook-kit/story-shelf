/**
 * Sets the page Worker's secrets, after its first deploy:
 *
 *   bun scripts/worker-secrets.ts client-secret <project-id> [--config <file>]   the OAuth web client's secret
 *   bun scripts/worker-secrets.ts seal-key [--replace] [--config <file>]         a new random SEAL_KEY
 *
 * The Worker is the one deploy.config.json names (workerName), else worker/wrangler.toml's.
 *
 * The client secret is read from Firebase Auth's Google provider with your gcloud sign-in and
 * piped straight into `wrangler secret put`; neither value is printed or written to disk.
 * A new SEAL_KEY makes the stored Drive connection unreadable, so seal-key refuses to replace one
 * without --replace; connect Drive again after it.
 */
import { existsSync } from 'node:fs';
import { configArg, loadConfig, workerName } from './deploy-config';

const { path: configPath, rest: argv } = configArg(process.argv.slice(2));
const WORKER = workerName(existsSync(configPath) ? loadConfig(configPath) : null);
const [cmd, ...rest] = argv;
const project = rest.find((a) => !a.startsWith('--'));

function hasSecret(name: string): boolean {
  const r = Bun.spawnSync(['bunx', 'wrangler', 'secret', 'list', '--name', WORKER!, '--format', 'json'], { stderr: 'inherit' });
  if (r.exitCode !== 0) throw new Error('wrangler secret list failed');
  return (JSON.parse(r.stdout.toString()) as { name: string }[]).some((s) => s.name === name);
}

async function put(name: string, value: string) {
  const p = Bun.spawn(['bunx', 'wrangler', 'secret', 'put', name, '--name', WORKER!], { stdin: 'pipe', stdout: 'inherit', stderr: 'inherit' });
  p.stdin.write(value);
  await p.stdin.end();
  if ((await p.exited) !== 0) throw new Error(`wrangler secret put ${name} failed`);
}

if (cmd === 'client-secret' && project) {
  let token = '';
  try {
    token = Bun.spawnSync(['gcloud', 'auth', 'print-access-token']).stdout.toString().trim();
  } catch {
    throw new Error('gcloud is not installed');
  }
  if (!token) throw new Error('gcloud gave no access token: run `gcloud auth login` first');
  const res = await fetch(`https://identitytoolkit.googleapis.com/admin/v2/projects/${project}/defaultSupportedIdpConfigs/google.com`, {
    headers: { Authorization: `Bearer ${token}`, 'x-goog-user-project': project },
  });
  if (res.status === 404) throw new Error('Google sign-in is not on for this project (README "Setting up")');
  if (res.status === 401 || res.status === 403) throw new Error(`Firebase Auth said ${res.status}: the gcloud account has no access to ${project}, or its sign-in is stale (gcloud auth login)`);
  if (!res.ok) throw new Error(`Firebase Auth said ${res.status}`);
  const { clientSecret } = (await res.json()) as { clientSecret?: string };
  if (!clientSecret) throw new Error('the Google provider has no client secret');
  await put('GOOGLE_CLIENT_SECRET', clientSecret);
} else if (cmd === 'seal-key') {
  if (!rest.includes('--replace') && hasSecret('SEAL_KEY')) throw new Error('SEAL_KEY is already set; --replace makes the stored Drive connection unreadable');
  await put('SEAL_KEY', Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64'));
} else {
  console.error('usage: bun scripts/worker-secrets.ts client-secret <project-id> | seal-key [--replace]');
  process.exit(2);
}
export {};

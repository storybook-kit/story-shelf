/**
 * A deployment's settings: deploy.config.json, kept with the deployment and never in this
 * repository (it is ignored here). None of it is a secret: a Firebase web config, an OAuth client
 * id, addresses. Pass `--config <file>` to deploy.ts and worker-secrets.ts to read it from elsewhere.
 */
import { existsSync, readFileSync } from 'node:fs';

export interface DeployConfig {
  firebaseProjectId: string;
  firebaseApiKey: string;
  firebaseAppId: string;
  googleClientId: string;
  /** The page Worker's name on Cloudflare; worker/wrangler.toml's when left out. */
  workerName?: string;
  /** The page Worker's address, e.g. https://story-shelf-pages.<subdomain>.workers.dev */
  pagesUrl: string;
  /** The app's addresses, e.g. https://<project>.web.app */
  appOrigins: string[];
  kvNamespaceId: string;
  /** A Google Cast app whose receiver is the app's /tv/ page (README "Showing a book on a TV"). Leave out to offer no TV. */
  castAppId?: string;
  /** The demo's sample books (README "The demo"): true deploys the samples Worker. Leave out to turn the demo off. */
  samples?: boolean;
  /** The samples Worker's name; samples/wrangler.toml's when left out. */
  samplesWorkerName?: string;
  /** The samples Worker's address; when left out, its workers.dev address on the page Worker's account. */
  samplesUrl?: string;
}

/** The value after `--config` in `args`, and the args without it. */
export function configArg(args: string[]): { path: string; rest: string[] } {
  const i = args.indexOf('--config');
  if (i === -1) return { path: 'deploy.config.json', rest: args };
  const path = args[i + 1];
  if (!path || path.startsWith('--')) throw new Error('--config needs a file');
  return { path, rest: [...args.slice(0, i), ...args.slice(i + 2)] };
}

export function loadConfig(path: string): DeployConfig {
  if (!existsSync(path)) throw new Error(`${path} is missing (README "Setting up")`);
  const config = JSON.parse(readFileSync(path, 'utf8')) as DeployConfig;
  for (const k of ['firebaseProjectId', 'firebaseApiKey', 'firebaseAppId', 'googleClientId', 'pagesUrl', 'appOrigins', 'kvNamespaceId'] as const) {
    const v = config[k];
    if (!v || (Array.isArray(v) && v.length === 0)) throw new Error(`${path}: ${k} is empty`);
  }
  return config;
}

/** The Worker's name: the deployment's, or worker/wrangler.toml's. */
export function workerName(config: DeployConfig | null): string {
  if (config?.workerName) return config.workerName;
  const name = /^name\s*=\s*"([^"]+)"/m.exec(readFileSync('worker/wrangler.toml', 'utf8'))?.[1];
  if (!name) throw new Error('worker/wrangler.toml has no name');
  return name;
}

import { sha256 } from './b64';
import { HttpError, type Env, type Fetch } from './env';

/**
 * Google OAuth for the owner's Drive. The app asks Google's code client for a one-time code with
 * the `drive.file` scope (not sensitive: it reaches only files this app made); the Worker exchanges
 * it for a refresh token, keeps it sealed in KV, and turns it into access tokens when it reads or
 * writes a page.
 */

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

interface TokenAnswer {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  id_token?: string;
  error?: string;
}

async function tokenCall(env: Env, fetchImpl: Fetch, body: Record<string, string>): Promise<TokenAnswer> {
  if (!env.GOOGLE_CLIENT_SECRET) throw new HttpError(503, 'drive-not-configured');
  let res: Response;
  try {
    res = await fetchImpl(env.GOOGLE_TOKEN_URL ?? TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, ...body }).toString(),
    });
  } catch {
    throw new HttpError(502, 'google-unreachable');
  }
  const answer = (await res.json().catch(() => ({}))) as TokenAnswer;
  if (!res.ok || !answer.access_token) {
    if (answer.error === 'invalid_grant') throw new HttpError(409, 'drive-revoked');
    throw new HttpError(res.status >= 500 ? 502 : 400, 'google-refused');
  }
  return answer;
}

function emailOf(idToken: string | undefined): string {
  const part = idToken?.split('.')[1];
  if (!part) return '';
  try {
    const claims = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '='))) as { email?: unknown };
    return typeof claims.email === 'string' ? claims.email.toLowerCase() : '';
  } catch {
    return '';
  }
}

export interface DriveGrant {
  refreshToken: string;
  account: string;
}

/** `redirectUri` is `postmessage` for Google's popup (the only mode the app uses). */
export async function exchangeCode(env: Env, code: string, fetchImpl: Fetch): Promise<DriveGrant> {
  const answer = await tokenCall(env, fetchImpl, { code, redirect_uri: 'postmessage', grant_type: 'authorization_code' });
  if (!(answer.scope ?? '').split(/\s+/).includes(DRIVE_SCOPE)) throw new HttpError(400, 'drive-not-allowed');
  if (!answer.refresh_token) throw new HttpError(400, 'no-lasting-access');
  return { refreshToken: answer.refresh_token, account: emailOf(answer.id_token) };
}

const cached = new Map<string, { token: string; expiresAt: number }>();

export const forgetAccessTokens = () => cached.clear();

export async function accessToken(env: Env, refreshToken: string, fetchImpl: Fetch, now = Date.now()): Promise<string> {
  const key = await sha256(refreshToken);
  const hit = cached.get(key);
  if (hit && hit.expiresAt - 5 * 60_000 > now) return hit.token;
  const answer = await tokenCall(env, fetchImpl, { refresh_token: refreshToken, grant_type: 'refresh_token' });
  const entry = { token: answer.access_token!, expiresAt: now + (answer.expires_in ?? 3600) * 1000 };
  cached.set(key, entry);
  return entry.token;
}

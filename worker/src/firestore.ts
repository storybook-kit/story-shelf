import { HttpError, type Env, type Fetch } from './env';

/**
 * Firestore reads made with the caller's own Firebase ID token, so the project's security rules
 * decide what the Worker may see on their behalf. Firestore also checks the token's signature and
 * expiry; a request it refuses never reaches Drive.
 */

type Value =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { timestampValue: string }
  | { nullValue: null }
  | { arrayValue: { values?: Value[] } }
  | { mapValue: { fields?: Record<string, Value> } };

export function plain(v: Value | undefined): unknown {
  if (!v) return undefined;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(plain);
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, plain(x)]));
  return undefined;
}

/** The document's fields, or null when it is missing or the rules refuse it (the caller can't tell which). */
export async function readDoc(env: Env, idToken: string, path: string, fetchImpl: Fetch): Promise<Record<string, unknown> | null> {
  const base = env.FIRESTORE_URL ?? 'https://firestore.googleapis.com';
  const url = `${base}/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/${path}`;
  let res: Response;
  try {
    res = await fetchImpl(url, { headers: { Authorization: `Bearer ${idToken}` } });
  } catch {
    throw new HttpError(502, 'firestore-unreachable');
  }
  if (res.status === 401) throw new HttpError(401, 'sign-in');
  if (res.status === 403 || res.status === 404) return null;
  if (!res.ok) throw new HttpError(502, 'firestore');
  const doc = (await res.json()) as { fields?: Record<string, Value> };
  return plain({ mapValue: { fields: doc.fields ?? {} } }) as Record<string, unknown>;
}

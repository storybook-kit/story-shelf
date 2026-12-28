export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export interface Env {
  /** The Firebase project whose ID tokens and Firestore rules decide access. */
  FIREBASE_PROJECT_ID: string;
  /** The OAuth web client the app asks Google's code client with (Firebase's auto-created one). */
  GOOGLE_CLIENT_ID: string;
  /** Secret: that client's secret, to exchange the owner's one-time code for a refresh token. */
  GOOGLE_CLIENT_SECRET?: string;
  /** Secret: 32+ random bytes, base64. Seals the Drive grant in KV and the TV tickets the Worker gives out, each under a key derived for that purpose. */
  SEAL_KEY: string;
  /** Secret, optional: the SHA-256 (base64url) of the publish script's key; without it the publish routes are off. */
  PUBLISH_KEY_SHA256?: string;
  /** Space-separated origins allowed to call this Worker (the app's site; a local preview in development). */
  APP_ORIGINS: string;
  /** Holds the sealed Drive grant and the Drive folder ids. */
  STORE: KVNamespace;
  /** Tests and local runs: the Firestore emulator's base URL (http://127.0.0.1:8080). */
  FIRESTORE_URL?: string;
  /** Tests and local runs: a stand-in for https://www.googleapis.com. */
  GOOGLE_API_URL?: string;
  /** Tests and local runs: a stand-in for https://oauth2.googleapis.com/token. */
  GOOGLE_TOKEN_URL?: string;
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

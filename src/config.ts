/** The app's name, in one place (the manifest and index.html repeat it). */
export const APP_NAME = 'Story Shelf';

const env = import.meta.env;

export const USE_EMULATORS = env.VITE_USE_EMULATORS === '1';
/**
 * The demo-only site (scripts/demo-site.ts): the sample library alone, with no sign-in, no Firebase
 * and no page Worker. It is a build of its own; a family's deployment never sets this.
 */
export const DEMO_ONLY = env.VITE_DEMO_ONLY === '1';
/** Where the app's code is published, linked from the demo-only site. */
export const SOURCE_URL = 'https://github.com/storybook-kit/story-shelf';
/** The page Worker's base URL, no trailing slash. */
export const PAGES_URL = String(env.VITE_PAGES_URL ?? '').replace(/\/$/, '');
/** Where the demo's sample books are served (the samples Worker), no trailing slash; empty turns the demo off. */
export const DEMO_URL = String(env.VITE_DEMO_URL ?? '').replace(/\/$/, '');
/** The OAuth web client Firebase created for Google sign-in (One Tap, and the owner's Drive connect). */
export const GOOGLE_CLIENT_ID = String(env.VITE_GOOGLE_CLIENT_ID ?? '');

/** The deployment's Google Cast app, whose page is /tv/; empty when it has none, and then no book offers a TV. */
export const CAST_APP_ID = String(env.VITE_CAST_APP_ID ?? '');

export const FIREBASE_CONFIG = {
  apiKey: String(env.VITE_FIREBASE_API_KEY ?? ''),
  projectId: String(env.VITE_FIREBASE_PROJECT_ID ?? ''),
  authDomain: String(env.VITE_FIREBASE_AUTH_DOMAIN || `${env.VITE_FIREBASE_PROJECT_ID}.firebaseapp.com`),
  appId: String(env.VITE_FIREBASE_APP_ID ?? ''),
};

/**
 * The browser key for Google's file picker (Add from Drive). Firebase's own key cannot take the
 * Picker API, so it is a separate key limited to that API and to the app's addresses.
 */
export const PICKER_API_KEY = String(env.VITE_PICKER_API_KEY ?? '');

/** localStorage keys carry this prefix. */
export const STORAGE_PREFIX = 'storyshelf:';

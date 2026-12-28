import { initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import { connectFirestoreEmulator, initializeFirestore, memoryLocalCache, type Firestore } from 'firebase/firestore';
import { DEMO_ONLY, FIREBASE_CONFIG, USE_EMULATORS } from './config';

/** The demo-only build creates no Firebase at all; anything that reached for it would fail loudly. */
function absent<T extends object>(what: string): T {
  return new Proxy({} as T, {
    get() {
      throw new Error(`${what}: the demo-only build has no Firebase`);
    },
  });
}

export const app: FirebaseApp = DEMO_ONLY ? absent('Firebase') : initializeApp(FIREBASE_CONFIG);
export const auth: Auth = DEMO_ONLY ? absent('Firebase Auth') : getAuth(app);
// Memory cache only: book titles and grants are not kept on the device between sessions.
export const db: Firestore = DEMO_ONLY ? absent('Firestore') : initializeFirestore(app, { localCache: memoryLocalCache() });

if (USE_EMULATORS && !DEMO_ONLY) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

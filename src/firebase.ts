import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, initializeFirestore, memoryLocalCache } from 'firebase/firestore';
import { FIREBASE_CONFIG, USE_EMULATORS } from './config';

export const app = initializeApp(FIREBASE_CONFIG);
export const auth = getAuth(app);
// Memory cache only: book titles and grants are not kept on the device between sessions.
export const db = initializeFirestore(app, { localCache: memoryLocalCache() });

if (USE_EMULATORS) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

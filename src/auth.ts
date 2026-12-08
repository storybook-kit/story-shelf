import { GoogleAuthProvider, signInWithCredential, signInWithPopup, signOut as fbSignOut, type User } from 'firebase/auth';
import { GOOGLE_CLIENT_ID, USE_EMULATORS } from './config';
import { auth } from './firebase';
import { loadGsi } from './gsi';

/**
 * Google sign-in. One Tap with auto-select signs a returning reader in with no click
 * (`signInSilently`); otherwise the "Sign in with Google" button opens Firebase's popup.
 */
export async function signInSilently(): Promise<User | null> {
  await auth.authStateReady();
  if (auth.currentUser) return auth.currentUser;
  if (!GOOGLE_CLIENT_ID || USE_EMULATORS) return null;
  let gsi;
  try {
    gsi = (await loadGsi()).id;
  } catch {
    return null;
  }
  return new Promise((resolve) => {
    gsi.initialize({
      client_id: GOOGLE_CLIENT_ID,
      auto_select: true,
      cancel_on_tap_outside: false,
      use_fedcm_for_prompt: true,
      itp_support: true,
      callback: async ({ credential }) => {
        try {
          resolve((await signInWithCredential(auth, GoogleAuthProvider.credential(credential))).user);
        } catch {
          resolve(null);
        }
      },
    });
    gsi.prompt((moment) => {
      if (moment.isNotDisplayed?.() || moment.isSkippedMoment?.() || moment.isDismissedMoment?.()) resolve(null);
    });
  });
}

export async function signInWithGoogle(): Promise<void> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  await signInWithPopup(auth, provider);
}

export async function signOut(): Promise<void> {
  window.google?.accounts?.id?.disableAutoSelect();
  await fbSignOut(auth);
}

/** The signed-in person's lowercase email, when Google or the email link verified it. */
export function verifiedEmail(user: User | null): string | null {
  return user?.email && user.emailVerified ? user.email.toLowerCase() : null;
}

declare global {
  interface Window {
    __testSignIn?: (email: string, name?: string) => Promise<void>;
    __testIdToken?: () => Promise<string | undefined>;
  }
}

// Browser tests sign in against the Auth emulator with an invented Google account.
if (USE_EMULATORS) {
  window.__testSignIn = async (email, name = 'Test Reader') => {
    const credential = GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true, name }));
    await signInWithCredential(auth, credential);
  };
  window.__testIdToken = async () => auth.currentUser?.getIdToken();
}

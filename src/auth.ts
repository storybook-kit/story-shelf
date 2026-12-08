import {
  GoogleAuthProvider,
  isSignInWithEmailLink,
  sendSignInLinkToEmail,
  signInWithCredential,
  signInWithEmailLink,
  signInWithPopup,
  signOut as fbSignOut,
  type User,
} from 'firebase/auth';
import { GOOGLE_CLIENT_ID, STORAGE_PREFIX, USE_EMULATORS } from './config';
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

/**
 * The address a sign-in link was asked for on this device, so opening the link needs no typing.
 * It is kept until the link is used or forgotten, at most a day, and never outlives a sign-out.
 */
const LINK_EMAIL = `${STORAGE_PREFIX}link-email`;
const LINK_EMAIL_DAY_MS = 24 * 60 * 60 * 1000;

/**
 * An emailed sign-in link, for a reader without a Google account. Firebase sends it to the
 * address; opening it signs that address in, verified, so the rules treat it like a Google sign-in.
 */
export async function sendSignInLink(email: string): Promise<void> {
  const address = email.trim().toLowerCase();
  await sendSignInLinkToEmail(auth, address, { url: `${window.location.origin}/`, handleCodeInApp: true });
  // The email has gone; without storage the link still works, by typing the address again.
  try {
    localStorage.setItem(LINK_EMAIL, JSON.stringify({ address, at: Date.now() }));
  } catch {
    /* storage refused (private browsing, full) */
  }
}

/** Whether this page was opened from a sign-in link. */
export function openedFromLink(): boolean {
  return isSignInWithEmailLink(auth, window.location.href);
}

/** The address the link was asked for, when it was asked for on this device in the last day. */
export function linkEmail(): string | null {
  try {
    const kept = JSON.parse(localStorage.getItem(LINK_EMAIL) ?? 'null') as { address?: unknown; at?: unknown } | null;
    if (kept && typeof kept.address === 'string' && typeof kept.at === 'number' && Date.now() - kept.at < LINK_EMAIL_DAY_MS) return kept.address;
    localStorage.removeItem(LINK_EMAIL);
  } catch {
    /* unreadable or refused: nothing kept */
  }
  return null;
}

function forgetLinkEmail(): void {
  try {
    localStorage.removeItem(LINK_EMAIL);
  } catch {
    /* storage refused */
  }
}

/** Forgets a link: its one-time code leaves the address bar, and the address kept for it goes. */
export function forgetLink(): void {
  forgetLinkEmail();
  window.history.replaceState(null, '', window.location.pathname);
}

/** Signs in with the link this page was opened from. The address must be the one it was sent to. */
export async function finishSignInLink(email: string): Promise<void> {
  await signInWithEmailLink(auth, email.trim().toLowerCase(), window.location.href);
  forgetLink();
}

export async function signOut(): Promise<void> {
  forgetLinkEmail();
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

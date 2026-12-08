import { useEffect, useRef, useState, type FormEvent } from 'react';
import { finishSignInLink, forgetLink, linkEmail, openedFromLink, sendSignInLink, signInWithGoogle } from '../auth';
import { APP_NAME } from '../config';
import { DEMO_ON } from '../demo';

const SPINES = [
  { c: '#5f7a6e', h: 104 },
  { c: '#b5835a', h: 92 },
  { c: '#56708f', h: 112 },
  { c: '#9a6b78', h: 98 },
  { c: '#7d5a44', h: 86 },
];

const codeOf = (e: unknown) => (e as { code?: string }).code ?? '';

function sendProblem(code: string): string {
  if (code === 'auth/invalid-email' || code === 'auth/missing-email') return "That doesn't look like an email address.";
  if (code === 'auth/quota-exceeded') return 'Too many sign-in links have gone out today. Please try again tomorrow, or sign in with Google.';
  if (code === 'auth/too-many-requests') return 'Too many tries for now. Please wait a little and try again.';
  if (code === 'auth/operation-not-allowed') return "Sign-in links are not turned on for this library yet. Please sign in with Google, or tell the library's owner.";
  // The owner matches this address against the authorized domains `admin.ts email-link` lists.
  if (code === 'auth/unauthorized-continue-uri') return `Sign-in links can't return to ${window.location.host} yet. Please sign in with Google, or tell the library's owner.`;
  return 'The link could not be sent. Please try again.';
}

/**
 * The welcome: Google sign-in, or for a reader without a Google account a link emailed to the
 * address they were invited at. Opening that link brings them back here to finish.
 */
export function SignIn({ onDemo }: { onDemo: () => void }) {
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // 'start': the welcome; 'finishing': using a link asked for on this device;
  // 'confirm': a link opened elsewhere, so the address must be typed again.
  const [stage, setStage] = useState<'start' | 'finishing' | 'confirm'>(() => (openedFromLink() ? (linkEmail() ? 'finishing' : 'confirm') : 'start'));
  const [emailForm, setEmailForm] = useState(false);
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);

  async function finish(address: string) {
    setBusy(true);
    setProblem(null);
    try {
      await finishSignInLink(address);
    } catch (e) {
      const code = codeOf(e);
      if (code === 'auth/invalid-action-code' || code === 'auth/expired-action-code') {
        forgetLink();
        setStage('start');
        setEmailForm(true);
        setProblem('That link has expired or was already used. You can ask for a new one.');
      } else if (code === 'auth/invalid-email') {
        setStage('confirm');
        setProblem("That isn't the address the link was sent to.");
      } else {
        setStage('confirm');
        setProblem('Sign-in did not finish. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  // Once, for the link this page was opened from (a link's code works only once).
  const started = useRef(false);
  useEffect(() => {
    const stored = linkEmail();
    if (started.current || stage !== 'finishing' || !stored) return;
    started.current = true;
    void finish(stored);
  }, [stage]);

  useEffect(() => {
    if (emailForm || stage === 'confirm') field.current?.focus();
  }, [emailForm, stage]);

  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setProblem(null);
    setSentTo(null);
    try {
      await sendSignInLink(email);
      setSentTo(email.trim().toLowerCase());
    } catch (err) {
      setProblem(sendProblem(codeOf(err)));
    } finally {
      setBusy(false);
    }
  }

  const emailField = (
    <>
      <label className="field-label" htmlFor="link-email">
        Your email address
      </label>
      <input ref={field} id="link-email" className="field" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
    </>
  );

  return (
    <div className="room">
      <main className="welcome">
        <div className="welcome-card">
          <div className="welcome-books" aria-hidden="true">
            {SPINES.map((s, i) => (
              <span key={i} style={{ background: s.c, height: s.h, animationDelay: `${i * 90}ms` }} />
            ))}
          </div>
          <div className="welcome-board" aria-hidden="true" />
          <h1>{APP_NAME}</h1>
          <p className="hand">our family's storybooks</p>

          {stage === 'finishing' && <p role="status">Signing you in…</p>}

          {stage === 'confirm' && (
            <form
              className="email-link"
              onSubmit={(e) => {
                e.preventDefault();
                void finish(email);
              }}
            >
              <p>To finish signing in, type the email address this link was sent to.</p>
              {emailField}
              <button className="primary-button" type="submit" disabled={busy}>
                Sign in
              </button>
              <button
                className="link-button"
                type="button"
                onClick={() => {
                  forgetLink();
                  setProblem(null);
                  setStage('start');
                  // The link form opens, and its address field takes the focus this button had.
                  setEmailForm(true);
                }}
              >
                Use Google, or ask for a new link
              </button>
            </form>
          )}

          {stage === 'start' && (
            <>
              <p>Sign in with the Google account your invitation was sent to.</p>
              <button
                className="primary-button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setProblem(null);
                  try {
                    await signInWithGoogle();
                  } catch (e) {
                    const code = codeOf(e);
                    if (!code.includes('popup-closed') && !code.includes('cancelled-popup')) setProblem('Sign-in did not finish. Please try again.');
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Sign in with Google
              </button>
              {emailForm ? (
                <form className="email-link" onSubmit={(e) => void send(e)}>
                  <p>We'll email a sign-in link to the address your invitation was sent to. Open it on this device.</p>
                  {emailField}
                  <button className="primary-button" type="submit" disabled={busy}>
                    Email me a link
                  </button>
                </form>
              ) : (
                <p className="email-way">
                  <button className="link-button" onClick={() => setEmailForm(true)}>
                    No Google account? Get a sign-in link by email
                  </button>
                </p>
              )}
            </>
          )}

          <p role="status" className="sent-line">
            {sentTo && `Sent. Open the link in the email to ${sentTo}; it works once.`}
          </p>
          <p role="alert" className="error-line">
            {problem}
          </p>
          {DEMO_ON && stage === 'start' && (
            <p className="demo-way">
              <button className="link-button" onClick={onDemo}>
                Look around with sample books
              </button>
            </p>
          )}
        </div>
      </main>
    </div>
  );
}

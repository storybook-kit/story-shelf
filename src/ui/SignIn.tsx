import { useState } from 'react';
import { signInWithGoogle } from '../auth';
import { APP_NAME } from '../config';
import { DEMO_ON } from '../demo';

const SPINES = [
  { c: '#5f7a6e', h: 104 },
  { c: '#b5835a', h: 92 },
  { c: '#56708f', h: 112 },
  { c: '#9a6b78', h: 98 },
  { c: '#7d5a44', h: 86 },
];

export function SignIn({ onDemo }: { onDemo: () => void }) {
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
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
                const code = (e as { code?: string }).code ?? '';
                if (!code.includes('popup-closed') && !code.includes('cancelled-popup')) setProblem('Sign-in did not finish. Please try again.');
              } finally {
                setBusy(false);
              }
            }}
          >
            Sign in with Google
          </button>
          {problem && <p className="error-line">{problem}</p>}
          {DEMO_ON && (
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

import { onAuthStateChanged, type User } from 'firebase/auth';
import { useEffect, useState } from 'react';
import { openedFromLink, signInSilently } from '../auth';
import { DEMO_PATH, isDemoPath } from '../demo';
import { auth } from '../firebase';
import { Library } from './Library';
import { SignIn } from './SignIn';

function go(path: string) {
  if (window.location.pathname !== path) window.history.pushState(null, '', path);
}

export function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [demo, setDemo] = useState(isDemoPath);
  useEffect(() => onAuthStateChanged(auth, setUser), []);
  useEffect(() => {
    const on = () => setDemo(isDemoPath());
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, []);
  useEffect(() => {
    // Google's One Tap stays out of the way while a sign-in link is being used.
    if (!demo && !openedFromLink()) void signInSilently();
  }, [demo]);

  if (demo)
    return (
      <Library
        key="demo"
        user={null}
        demo
        onLeave={() => {
          go('/');
          setDemo(false);
        }}
      />
    );
  if (user === undefined) return <div className="room" aria-busy="true" />;
  return user ? (
    <Library key={user.uid} user={user} />
  ) : (
    <SignIn
      onDemo={() => {
        go(DEMO_PATH);
        setDemo(true);
      }}
    />
  );
}

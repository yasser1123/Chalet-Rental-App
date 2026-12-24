import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { watchProfile } from './data/users';
import { auth, db } from './firebase';

const SessionContext = createContext(null);

/** Knows who is signed in and which role they have, and follows both while the app is open. */
export function SessionProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined: not known yet, null: nobody
  const [profile, setProfile] = useState(undefined);
  const uid = user?.uid;

  useEffect(() => onAuthStateChanged(auth, setUser), []);

  useEffect(() => {
    if (!uid) return undefined;
    const stop = watchProfile(db, uid, setProfile, () => setProfile(null));
    return () => {
      stop();
      setProfile(undefined);
    };
  }, [uid]);

  const session = useMemo(
    () => ({
      loading: user === undefined || (Boolean(user) && profile === undefined),
      user,
      username: profile?.username,
      // These only decide which buttons are shown. The database checks the role again on every write.
      isAdmin: profile?.role === 'admin',
      isStaff: profile?.role === 'admin' || profile?.role === 'assistant',
    }),
    [user, profile],
  );
  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}

export const useSession = () => useContext(SessionContext);

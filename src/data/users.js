import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { cleanText } from '../domain/text';

/** Written once, right after sign-up. The rules refuse a profile that brings its own role. */
export function createProfile(db, user, username) {
  return setDoc(doc(db, 'users', user.uid), { username: cleanText(username), email: user.email });
}

/** Calls onChange with the profile, or null, now and after every change, for example when a role is given. */
export function watchProfile(db, uid, onChange, onError) {
  return onSnapshot(
    doc(db, 'users', uid),
    (snapshot) => onChange(snapshot.exists() ? snapshot.data() : null),
    onError,
  );
}

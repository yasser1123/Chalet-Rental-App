import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, getReactNativePersistence, initializeAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { emulators } from '../firebase.json';

// Firebase starts here and nowhere else. With EXPO_PUBLIC_FIREBASE_EMULATOR_HOST set, the app talks
// to the emulator on that host and has no way to reach the live project: it does not even get its name.
const emulatorHost = process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST;

// These values only say which project to talk to, and every copy of the app contains them.
// They are not a password: firestore.rules decides what a person may read and write.
const liveProject = {
  apiKey: 'AIzaSyD8bAK12lgZhYtrSM-odzaEjdS_OZmRCdA',
  authDomain: 'chalet-rental-app.firebaseapp.com',
  projectId: 'chalet-rental-app',
  storageBucket: 'chalet-rental-app.appspot.com',
  messagingSenderId: '345787228069',
  appId: '1:345787228069:web:d8466b77e9f0e58900124c',
};
const emulatorProject = { apiKey: 'emulator', projectId: 'demo-chalet-rental' };

const app = initializeApp(emulatorHost ? emulatorProject : liveProject);

// A phone has to be told where to remember the sign-in. A browser does that by itself.
const auth =
  Platform.OS === 'web' ? getAuth(app) : initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) });
const db = getFirestore(app);

if (emulatorHost) {
  connectAuthEmulator(auth, `http://${emulatorHost}:${emulators.auth.port}`, { disableWarnings: true });
  connectFirestoreEmulator(db, emulatorHost, emulators.firestore.port);
}

export { auth, db };

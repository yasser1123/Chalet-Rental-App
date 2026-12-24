// Fills the emulator with invented accounts and chalets, to try the app by hand: npm run seed
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { connect } from './lib/connect.js';

// These accounts exist only inside the emulator on this computer.
const PASSWORD = 'emulator-only';
const ACCOUNTS = [
  { uid: 'admin', username: 'المدير', role: 'admin' },
  { uid: 'assistant', username: 'المساعد', role: 'assistant' },
  { uid: 'assistant-2', username: 'المساعد الثاني', role: 'assistant' },
  { uid: 'customer', username: 'عميل' },
];
const CHALETS = [
  { id: 'nawras', name: 'شاليه النورس', description: 'غرفتان وتراس على البحر', price: 1500, resort: 'قرية تجريبية', isPublic: true },
  { id: 'morgan', name: 'شاليه المرجان', description: 'ثلاث غرف وحديقة', price: 2200, resort: 'قرية تجريبية', isPublic: true },
  { id: 'hidden', name: 'شاليه تحت الصيانة', description: 'لا يظهر للعملاء', price: 1800, resort: 'قرية تجريبية', isPublic: false },
];

const { app, where } = connect({ emulator: true });
const auth = getAuth(app);
const db = getFirestore(app);

for (const { uid, username, role } of ACCOUNTS) {
  const email = `${uid}@example.com`;
  await auth.deleteUser(uid).catch(() => {}); // from an earlier run
  await auth.createUser({ uid, email, password: PASSWORD });
  await db.doc(`users/${uid}`).set({ username, email, ...(role && { role }) });
}
for (const { id, ...chalet } of CHALETS) {
  await db.recursiveDelete(db.doc(`chalets/${id}`));
  await db.doc(`chalets/${id}`).set({ ...chalet, createdAt: FieldValue.serverTimestamp() });
  await db.doc(`chalets/${id}/private/owner`).set({ ownerContact: '01000000000' });
}
console.log(`Ready on ${where}. Sign in with ${ACCOUNTS.map(({ uid }) => `${uid}@example.com`).join(', ')} and the password "${PASSWORD}".`);

// Gives an account a role. No screen can do this, so that nobody can make themselves an admin.
//
//   npm run set-role -- --emulator --email someone@example.com --role admin
//   npm run set-role -- --project <name> --email someone@example.com --role assistant
//   Roles: admin, assistant, none
import { parseArgs } from 'node:util';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { connect } from './lib/connect.js';

const { values: options } = parseArgs({
  options: {
    emulator: { type: 'boolean' },
    project: { type: 'string' },
    email: { type: 'string' },
    role: { type: 'string' },
  },
});
if (!options.email || !['admin', 'assistant', 'none'].includes(options.role)) {
  throw new Error('Use --email <address> and --role admin, assistant or none.');
}

const { app, where } = connect(options);
const { uid } = await getAuth(app).getUserByEmail(options.email);
await getFirestore(app)
  .doc(`users/${uid}`)
  .set({ role: options.role === 'none' ? FieldValue.delete() : options.role }, { merge: true });
console.log(`${options.email} is now "${options.role}" on ${where}.`);

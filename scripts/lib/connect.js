import { readFileSync } from 'node:fs';
import { applicationDefault, initializeApp } from 'firebase-admin/app';

const { emulators } = JSON.parse(readFileSync(new URL('../../firebase.json', import.meta.url), 'utf8'));
export const EMULATOR_PROJECT = 'demo-chalet-rental';

/**
 * Connects a script to the emulator with --emulator, or to a real project with --project <name>.
 * There is no default, so nobody reaches a live project by forgetting an option.
 */
export function connect({ emulator, project }) {
  if (Boolean(emulator) === Boolean(project)) throw new Error('Say where: --emulator or --project <name>, not both.');
  if (emulator) {
    process.env.FIRESTORE_EMULATOR_HOST = `${emulators.firestore.host}:${emulators.firestore.port}`;
    process.env.FIREBASE_AUTH_EMULATOR_HOST = `${emulators.auth.host}:${emulators.auth.port}`;
    return { app: initializeApp({ projectId: EMULATOR_PROJECT }), where: `the emulator (${EMULATOR_PROJECT})` };
  }
  delete process.env.FIRESTORE_EMULATOR_HOST;
  delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
  return { app: initializeApp({ projectId: project, credential: applicationDefault() }), where: `the live project ${project}` };
}

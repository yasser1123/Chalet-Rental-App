import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDocs, setDoc, setLogLevel } from 'firebase/firestore';
import { listNights } from '../../src/domain/dates';

// These tests talk to the Firestore emulator on this computer and to nothing else: a project name
// that starts with "demo-" does not exist outside the emulator.
const { host, port } = JSON.parse(readFileSync('firebase.json', 'utf8')).emulators.firestore;

export const PUBLIC_CHALET = 'public-chalet';
export const HIDDEN_CHALET = 'hidden-chalet';

export const chalet = (changes = {}) => ({
  name: 'شاليه تجريبي',
  description: 'غرفتان',
  price: 1500,
  resort: 'قرية تجريبية',
  isPublic: true,
  createdAt: new Date('2026-01-01T10:00:00Z'),
  ...changes,
});

export const bookingForm = (changes = {}) => ({
  checkIn: '2027-07-01',
  checkOut: '2027-07-08',
  customerName: 'ضيف تجريبي',
  customerPhone: '01000000000',
  numberOfPeople: '4',
  notes: '',
  ...changes,
});

const rulesFile = process.env.RULES_FILE ?? 'firestore.rules';

/** Starts an empty database of its own for one test file. */
export async function startDatabase(name, rules = readFileSync(rulesFile, 'utf8')) {
  setLogLevel('error'); // refused writes are expected here, so do not print a warning for each one
  const environment = await initializeTestEnvironment({
    projectId: `demo-chalet-${name}`,
    firestore: { host, port, rules },
  });

  return {
    /** The database as a person sees it. `uid` null means nobody is signed in. */
    as(uid) {
      const context = uid
        ? environment.authenticatedContext(uid, { email: `${uid}@example.com` })
        : environment.unauthenticatedContext();
      return context.firestore();
    },
    /** Reads or writes without any rules, to prepare a test or to look at the result. */
    async withoutRules(action) {
      let result;
      await environment.withSecurityRulesDisabled(async (context) => {
        result = await action(context.firestore());
      });
      return result;
    },
    /** One admin, assistants, one customer without a role, a public and a hidden chalet. */
    async reset({ assistants = 1 } = {}) {
      await environment.clearFirestore();
      await this.withoutRules(async (db) => {
        const profile = (uid, role) =>
          setDoc(doc(db, 'users', uid), { username: uid, email: `${uid}@example.com`, ...(role && { role }) });
        await Promise.all([
          profile('admin', 'admin'),
          profile('customer'),
          ...Array.from({ length: assistants }, (_, i) => profile(`assistant-${i + 1}`, 'assistant')),
          setDoc(doc(db, 'chalets', PUBLIC_CHALET), chalet()),
          setDoc(doc(db, 'chalets', HIDDEN_CHALET), chalet({ isPublic: false })),
          setDoc(doc(db, 'chalets', PUBLIC_CHALET, 'private', 'owner'), { ownerContact: '01100000000' }),
          setDoc(doc(db, 'chalets', HIDDEN_CHALET, 'private', 'owner'), { ownerContact: '01200000000' }),
        ]);
      });
    },
    /** Everything booked for a chalet: the reservations, and the calendar as { '2027-07-01': reservationId }. */
    bookingsOf(chaletId) {
      return this.withoutRules(async (db) => {
        const reservations = await getDocs(collection(db, 'chalets', chaletId, 'reservations'));
        const months = await getDocs(collection(db, 'chalets', chaletId, 'months'));
        const nights = {};
        months.forEach((month) => {
          Object.entries(month.data().nights).forEach(([day, id]) => {
            nights[`${month.id}-${day}`] = id;
          });
        });
        return { reservations: reservations.docs.map((found) => ({ id: found.id, ...found.data() })), nights };
      });
    },
    stop: () => environment.cleanup(),
  };
}

/** The nights that more than one reservation claims. Empty means nobody is booked twice. */
export function nightsBookedTwice(reservations) {
  const claims = {};
  reservations.forEach(({ checkIn, checkOut }) => {
    listNights(checkIn, checkOut).forEach((night) => {
      claims[night] = (claims[night] ?? 0) + 1;
    });
  });
  return Object.keys(claims).filter((night) => claims[night] > 1);
}

/** The calendar that these reservations should have. */
export function calendarOf(reservations) {
  return Object.fromEntries(
    reservations.flatMap(({ id, checkIn, checkOut }) => listNights(checkIn, checkOut).map((night) => [night, id])),
  );
}

// Who may do what. Every line below is tried by every kind of person against the real rules file.
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { bookStay, cancelBooking } from '../../src/data/bookings';
import { HIDDEN_CHALET, PUBLIC_CHALET, bookingForm, chalet, startDatabase } from './support';

const PEOPLE = {
  'signed out': null,
  'an account without a role': 'customer',
  'an assistant': 'assistant-1',
  'the admin': 'admin',
};
const NOBODY = [];
const ADMIN = ['the admin'];
const STAFF = ['an assistant', 'the admin'];
const SIGNED_IN = ['an account without a role', 'an assistant', 'the admin'];

let database;
let booked; // reservation ids made before each test

beforeAll(async () => {
  database = await startDatabase('roles');
});
beforeEach(async () => {
  await database.reset();
  const admin = database.as('admin');
  booked = {
    [PUBLIC_CHALET]: await bookStay(admin, 'admin', PUBLIC_CHALET, bookingForm()),
    [HIDDEN_CHALET]: await bookStay(admin, 'admin', HIDDEN_CHALET, bookingForm()),
  };
  // A month whose booking was cancelled is still there, but empty.
  await cancelBooking(admin, PUBLIC_CHALET, await bookStay(admin, 'admin', PUBLIC_CHALET, bookingForm({ checkIn: '2027-09-01', checkOut: '2027-09-02' })));
});
afterAll(() => database.stop());

const newChalet = () => chalet({ createdAt: serverTimestamp() });
const august = bookingForm({ checkIn: '2027-08-01', checkOut: '2027-08-03' });
const chaletDoc = (db, id, ...path) => doc(db, 'chalets', id, ...path);

// A reservation and its nights always go together, and the rule for months asks for the role as well.
// These two are about records that came apart, for example by hand in the console: then the rule for
// reservations is the only one that asks.
const LOOSE = { checkIn: '2027-10-10', checkOut: '2027-10-12', customerName: 'ضيف', customerPhone: '01000000000', numberOfPeople: 2, notes: '' };
const looseDoc = (db) => chaletDoc(db, PUBLIC_CHALET, 'reservations', 'loose');
const october = (nights) =>
  database.withoutRules((db) => setDoc(chaletDoc(db, PUBLIC_CHALET, 'months', '2027-10'), { nights, lastReservationId: 'loose' }));

async function addToNightsAlreadyThere(db, uid) {
  await october({ 10: 'loose', 11: 'loose' });
  return setDoc(looseDoc(db), { ...LOOSE, createdBy: uid ?? 'nobody', createdAt: serverTimestamp() });
}

async function deleteWithoutNights(db) {
  await october({});
  await database.withoutRules((open) => setDoc(looseDoc(open), { ...LOOSE, createdBy: 'admin', createdAt: serverTimestamp() }));
  return deleteDoc(looseDoc(db));
}

const ACTIONS = [
  // [what, who may, how]
  ['read their own profile', SIGNED_IN, (db, uid) => getDoc(doc(db, 'users', uid ?? 'customer'))],
  ["read someone else's profile", NOBODY, (db, uid) => getDoc(doc(db, 'users', uid === 'customer' ? 'admin' : 'customer'))],
  ['list all profiles', NOBODY, (db) => getDocs(collection(db, 'users'))],
  ['change their own profile', NOBODY, (db, uid) => updateDoc(doc(db, 'users', uid ?? 'customer'), { username: 'x' })],
  ['give themselves the admin role', NOBODY, (db, uid) => updateDoc(doc(db, 'users', uid ?? 'customer'), { role: 'admin' })],
  ['give someone else a role', NOBODY, (db, uid) => updateDoc(doc(db, 'users', uid === 'customer' ? 'assistant-1' : 'customer'), { role: 'assistant' })],
  ['replace their own profile with one that has a role', NOBODY, (db, uid) => setDoc(doc(db, 'users', uid ?? 'customer'), { username: 'x', email: `${uid}@example.com`, role: 'admin' })],
  ['delete their own profile', NOBODY, (db, uid) => deleteDoc(doc(db, 'users', uid ?? 'customer'))],

  ['read a public chalet', SIGNED_IN, (db) => getDoc(chaletDoc(db, PUBLIC_CHALET))],
  ['read a hidden chalet', ADMIN, (db) => getDoc(chaletDoc(db, HIDDEN_CHALET))],
  ['list the public chalets', SIGNED_IN, (db) => getDocs(query(collection(db, 'chalets'), where('isPublic', '==', true)))],
  ['list all chalets', ADMIN, (db) => getDocs(collection(db, 'chalets'))],
  ['add a chalet', ADMIN, (db) => setDoc(chaletDoc(db, 'new-chalet'), newChalet())],
  ['change a chalet', ADMIN, (db) => updateDoc(chaletDoc(db, PUBLIC_CHALET), { price: 2000 })],
  ['hide a chalet', ADMIN, (db) => updateDoc(chaletDoc(db, PUBLIC_CHALET), { isPublic: false })],
  ['delete a chalet', ADMIN, (db) => deleteDoc(chaletDoc(db, PUBLIC_CHALET))],

  ["read the owner's phone of a public chalet", STAFF, (db) => getDoc(chaletDoc(db, PUBLIC_CHALET, 'private', 'owner'))],
  ["read the owner's phone of a hidden chalet", ADMIN, (db) => getDoc(chaletDoc(db, HIDDEN_CHALET, 'private', 'owner'))],
  ['list the private records', NOBODY, (db) => getDocs(collection(db, 'chalets', PUBLIC_CHALET, 'private'))],
  ["change the owner's phone", ADMIN, (db) => setDoc(chaletDoc(db, PUBLIC_CHALET, 'private', 'owner'), { ownerContact: '0' })],
  ["delete the owner's phone", ADMIN, (db) => deleteDoc(chaletDoc(db, PUBLIC_CHALET, 'private', 'owner'))],
  ['read the bookings that were set aside', NOBODY, (db) => getDoc(chaletDoc(db, PUBLIC_CHALET, 'private', 'oldBookings'))],
  ['change the bookings that were set aside', NOBODY, (db) => setDoc(chaletDoc(db, PUBLIC_CHALET, 'private', 'oldBookings'), { bookings: [] })],
  ['delete the bookings that were set aside', ADMIN, (db) => deleteDoc(chaletDoc(db, PUBLIC_CHALET, 'private', 'oldBookings'))],
  ['write another private record', NOBODY, (db) => setDoc(chaletDoc(db, PUBLIC_CHALET, 'private', 'other'), { ownerContact: '0' })],

  ['read one month of a public chalet', SIGNED_IN, (db) => getDoc(chaletDoc(db, PUBLIC_CHALET, 'months', '2027-07'))],
  ['read the calendar of a public chalet', SIGNED_IN, (db) => getDocs(collection(db, 'chalets', PUBLIC_CHALET, 'months'))],
  ['read the calendar of a hidden chalet', ADMIN, (db) => getDocs(collection(db, 'chalets', HIDDEN_CHALET, 'months'))],
  ['delete a month with bookings', NOBODY, (db) => deleteDoc(chaletDoc(db, PUBLIC_CHALET, 'months', '2027-07'))],
  ['delete an empty month', ADMIN, (db) => deleteDoc(chaletDoc(db, PUBLIC_CHALET, 'months', '2027-09'))],

  ['read a reservation', STAFF, (db) => getDoc(chaletDoc(db, PUBLIC_CHALET, 'reservations', booked[PUBLIC_CHALET]))],
  ['list the reservations of a public chalet', STAFF, (db) => getDocs(collection(db, 'chalets', PUBLIC_CHALET, 'reservations'))],
  ['list the reservations of a hidden chalet', ADMIN, (db) => getDocs(collection(db, 'chalets', HIDDEN_CHALET, 'reservations'))],
  ['book a public chalet', STAFF, (db, uid) => bookStay(db, uid, PUBLIC_CHALET, august)],
  ['book a hidden chalet', ADMIN, (db, uid) => bookStay(db, uid, HIDDEN_CHALET, august)],
  ['change a reservation', NOBODY, (db) => updateDoc(chaletDoc(db, PUBLIC_CHALET, 'reservations', booked[PUBLIC_CHALET]), { notes: 'x' })],
  ['cancel a booking of a public chalet', STAFF, (db) => cancelBooking(db, PUBLIC_CHALET, booked[PUBLIC_CHALET])],
  ['cancel a booking of a hidden chalet', ADMIN, (db) => cancelBooking(db, HIDDEN_CHALET, booked[HIDDEN_CHALET])],
  ['add a reservation whose nights are already there', STAFF, addToNightsAlreadyThere],
  ['delete a reservation whose nights are gone', STAFF, deleteWithoutNights],

  ['read a collection the rules do not know', NOBODY, (db) => getDocs(collection(db, 'other'))],
  ['write a collection the rules do not know', NOBODY, (db) => setDoc(doc(db, 'other', 'x'), { a: 1 })],
];

describe.each(Object.entries(PEOPLE))('%s', (person, uid) => {
  test.each(ACTIONS)('%s', async (what, whoMay, action) => {
    const attempt = action(database.as(uid), uid);
    if (whoMay.includes(person)) await assertSucceeds(attempt);
    else await assertFails(attempt);
  });
});

describe('a new account writes its own profile', () => {
  const profile = (changes = {}) => ({ username: 'جديد', email: 'new@example.com', ...changes });
  const write = (uid, data) => setDoc(doc(database.as('new'), 'users', uid), data);

  test('with a name and its own email', async () => {
    await assertSucceeds(write('new', profile()));
  });

  test.each([
    ['with the admin role', 'new', profile({ role: 'admin' })],
    ['with the assistant role', 'new', profile({ role: 'assistant' })],
    ['with an empty role', 'new', profile({ role: '' })],
    ["with someone else's email", 'new', profile({ email: 'admin@example.com' })],
    ['without a name', 'new', profile({ username: '' })],
    ['with a name that is not text', 'new', profile({ username: 7 })],
    ['with a list as the name', 'new', profile({ username: ['x'] })],
    ['with an endless name', 'new', profile({ username: 'a'.repeat(101) })],
    ['in the place of another account', 'someone-else', profile()],
  ])('but not %s', async (_, uid, data) => {
    await assertFails(write(uid, data));
  });
});

test('a role counts from the moment it is given and stops when it is taken away', async () => {
  const customer = database.as('customer');
  const setRole = (role) => database.withoutRules((db) => updateDoc(doc(db, 'users', 'customer'), { role }));
  const readBookings = () => getDocs(collection(customer, 'chalets', PUBLIC_CHALET, 'reservations'));

  await assertFails(readBookings());
  await setRole('assistant');
  await assertSucceeds(readBookings());
  await setRole('');
  await assertFails(readBookings());
});

test('only the exact role names count', async () => {
  for (const role of ['Admin', 'ADMIN', 'owner', true, ['admin'], { admin: true }]) {
    await database.withoutRules((db) => updateDoc(doc(db, 'users', 'customer'), { role }));
    await assertFails(getDocs(collection(database.as('customer'), 'chalets', PUBLIC_CHALET, 'reservations')));
  }
});

import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { readFileSync } from 'node:fs';
import { collection, doc, getDoc } from 'firebase/firestore';
import { findProblems, migrate } from '../../scripts/lib/migrate';
import { bookStay, cancelBooking } from '../../src/data/bookings';
import { updateChalet } from '../../src/data/chalets';
import { bookingForm, calendarOf, startDatabase } from './support';

const { host, port } = JSON.parse(readFileSync('firebase.json', 'utf8')).emulators.firestore;
const TIME_ZONE = { timeZone: 'Africa/Cairo' };

let database;
let app;
let db;

beforeAll(async () => {
  process.env.FIRESTORE_EMULATOR_HOST = `${host}:${port}`;
  database = await startDatabase('migration');
  app = initializeApp({ projectId: 'demo-chalet-migration' });
  db = getFirestore(app);
});
beforeEach(async () => {
  await database.reset();
  await Promise.all((await db.collection('chalets').get()).docs.map((chalet) => db.recursiveDelete(chalet.ref)));
});
afterAll(async () => {
  await deleteApp(app);
  await database.stop();
});

const old = (start, end, customerName) => ({
  rentStartDate: `${start}T22:30:00.000Z`, // half past midnight on the next day in Egypt
  rentEndDate: `${end}T22:30:00.000Z`,
  customerName,
  customerPhone: '01000000000',
  numberOfPeople: '4',
  notes: '',
});
const oldChalet = (reservations) => ({
  name: 'شاليه قديم',
  description: 'غرفتان',
  price: '1500',
  resort: 'قرية تجريبية',
  ownerContact: '01100000000',
  isPublic: true,
  createdAt: new Date('2024-08-01T10:00:00Z'),
  reservations,
});
const everything = async () => {
  const result = {};
  const read = async (parent) => {
    for (const part of await parent.listCollections()) {
      for (const found of (await part.get()).docs) {
        result[found.ref.path] = found.data();
        await read(found.ref);
      }
    }
  };
  await read(db);
  return result;
};

beforeEach(async () => {
  await db.doc('chalets/old').set(
    oldChalet([
      old('2027-01-04', '2027-01-07', 'first'), // the nights of 5, 6 and 7 January
      old('2027-01-06', '2027-01-09', 'overlaps the first'),
      old('2027-01-29', '2027-02-01', 'over the end of the month'),
      old('2027-03-09', '2027-03-04', 'ends before it starts'),
    ]),
  );
});

test('without write it only reports', async () => {
  const before = await everything();
  const [report] = await migrate(db, TIME_ZONE);
  expect(report).toMatchObject({ id: 'old', movesOwnerContact: true, changes: { price: 1500 } });
  expect(report.move.map(({ reservation }) => reservation.customerName)).toEqual(['first', 'over the end of the month']);
  expect(report.setAside.map(({ reason }) => reason)).toEqual(['overlap', 'end-before-start']);
  expect(await everything()).toEqual(before);
});

test('with write it moves what is sound, keeps the rest for a person and cleans the public record', async () => {
  await migrate(db, { ...TIME_ZONE, write: true });

  const { reservations, nights } = await database.bookingsOf('old');
  expect(reservations.map(({ customerName, checkIn, checkOut }) => [customerName, checkIn, checkOut]).sort()).toEqual([
    ['first', '2027-01-05', '2027-01-08'],
    ['over the end of the month', '2027-01-30', '2027-02-02'],
  ]);
  expect(nights).toEqual(calendarOf(reservations));
  expect(await findProblems(db)).toEqual([]);

  expect((await db.doc('chalets/old').get()).data()).toEqual({
    name: 'شاليه قديم',
    description: 'غرفتان',
    price: 1500,
    resort: 'قرية تجريبية',
    isPublic: true,
    createdAt: expect.anything(),
  });
  expect((await db.doc('chalets/old/private/owner').get()).data()).toEqual({ ownerContact: '01100000000' });
  const { bookings } = (await db.doc('chalets/old/private/oldBookings').get()).data();
  expect(bookings.map(({ reason, booking }) => [reason, booking.customerName, booking.customerPhone])).toEqual([
    ['overlap', 'overlaps the first', '01000000000'],
    ['end-before-start', 'ends before it starts', '01000000000'],
  ]);
});

test('a second run finds nothing to do and changes nothing', async () => {
  await migrate(db, { ...TIME_ZONE, write: true });
  const before = await everything();
  const [report] = await migrate(db, { ...TIME_ZONE, write: true });
  expect(report).toMatchObject({ move: [], setAside: [], changes: {}, problems: [], movesOwnerContact: false });
  expect(await everything()).toEqual(before);
});

test('the app works on moved data: the nights are taken, a booking can be cancelled, the chalet can be edited', async () => {
  await migrate(db, { ...TIME_ZONE, write: true });
  const assistant = database.as('assistant-1');
  const january = bookingForm({ checkIn: '2027-01-07', checkOut: '2027-01-09' });
  await expect(bookStay(assistant, 'assistant-1', 'old', january)).rejects.toMatchObject({ code: 'dates-taken', details: ['2027-01-07'] });

  const first = (await database.bookingsOf('old')).nights['2027-01-07'];
  expect(await cancelBooking(assistant, 'old', first)).toBe(true);
  await bookStay(assistant, 'assistant-1', 'old', january);

  await updateChalet(database.as('admin'), 'old', { name: 'شاليه قديم', price: '1600', isPublic: true, ownerContact: '' });
  expect((await db.doc('chalets/old').get()).data().price).toBe(1600);
});

test('nobody can read the bookings that were set aside through the app', async () => {
  await migrate(db, { ...TIME_ZONE, write: true });
  for (const uid of ['customer', 'assistant-1', 'admin', null]) {
    const path = doc(collection(database.as(uid), 'chalets', 'old', 'private'), 'oldBookings');
    await expect(getDoc(path)).rejects.toMatchObject({ code: 'permission-denied' });
  }
});

test('the check at the end notices a calendar that does not match', async () => {
  await migrate(db, { ...TIME_ZONE, write: true });
  await db.doc('chalets/old/months/2027-01').update({ 'nights.20': 'nobody' });
  expect(await findProblems(db)).toEqual(['old: 2027-01-20 is nobody in the calendar, but belongs to nobody']);
});

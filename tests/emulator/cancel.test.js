import * as firestore from 'firebase/firestore';
import { arrayUnion, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { bookStay, cancelBooking } from '../../src/data/bookings';
import { PUBLIC_CHALET, bookingForm, calendarOf, chalet, startDatabase } from './support';

// A copy, so that one test can replace a function.
jest.mock('firebase/firestore', () => ({ __esModule: true, ...jest.requireActual('firebase/firestore') }));

let database;

beforeAll(async () => {
  database = await startDatabase('cancel');
});
beforeEach(() => database.reset({ assistants: 2 }));
afterAll(() => database.stop());

const book = (day) =>
  bookStay(database.as('assistant-1'), 'assistant-1', PUBLIC_CHALET, bookingForm({ checkIn: `2027-07-0${day}`, checkOut: `2027-07-0${day + 1}` }));

test('the nights of a cancelled booking can be booked again', async () => {
  const id = await book(1);
  await expect(book(1)).rejects.toMatchObject({ code: 'dates-taken', details: ['2027-07-01'] });
  expect(await cancelBooking(database.as('assistant-2'), PUBLIC_CHALET, id)).toBe(true);
  await expect(book(1)).resolves.toEqual(expect.any(String));
});

test('a booking that was saved although the answer got lost is not refused by its own nights', async () => {
  // The connection drops after the database saved the booking. The app only sees "unavailable" and tries again.
  let drops = 1;
  jest.spyOn(firestore, 'runTransaction').mockImplementationOnce(async (db, action) => {
    const real = jest.requireActual('firebase/firestore').runTransaction;
    await real(db, action);
    drops -= 1;
    return real(db, action); // what the SDK does after "unavailable"
  });
  const id = await book(1);
  expect(drops).toBe(0);
  const { reservations, nights } = await database.bookingsOf(PUBLIC_CHALET);
  expect(reservations).toHaveLength(1);
  expect(nights).toEqual({ '2027-07-01': id });
});

test('two assistants cancel the same booking at once: only that booking goes', async () => {
  const first = await book(1);
  const second = await book(2);
  const third = await book(3);

  const results = await Promise.all(['assistant-1', 'assistant-2'].map((uid) => cancelBooking(database.as(uid), PUBLIC_CHALET, first)));
  expect(results.sort()).toEqual([false, true]);

  const { reservations, nights } = await database.bookingsOf(PUBLIC_CHALET);
  expect(reservations.map(({ id }) => id).sort()).toEqual([second, third].sort());
  expect(nights).toEqual(calendarOf(reservations));
});

test('two assistants cancel different bookings of one month at once: both go, nothing else does', async () => {
  const [first, second, third] = [await book(1), await book(2), await book(3)];
  await Promise.all([
    cancelBooking(database.as('assistant-1'), PUBLIC_CHALET, first),
    cancelBooking(database.as('assistant-2'), PUBLIC_CHALET, second),
  ]);
  const { reservations, nights } = await database.bookingsOf(PUBLIC_CHALET);
  expect(reservations.map(({ id }) => id)).toEqual([third]);
  expect(nights).toEqual(calendarOf(reservations));
});

// The control: the way the app cancelled before, by position in a list, copied from
// app/chaletReservationsScreen.jsx at commit 9f74450.
test('the old design, for comparison: two assistants cancel the first booking and the second one is lost too', async () => {
  const old = await startDatabase('cancel-old-design', `rules_version = '2';
    service cloud.firestore { match /databases/{database}/documents {
      match /{document=**} { allow read, write: if request.auth != null; } } }`);
  const chaletOf = (uid) => doc(old.as(uid), 'chalets', PUBLIC_CHALET);
  await setDoc(chaletOf('assistant-1'), chalet());
  for (const customerName of ['first', 'second', 'third']) {
    await updateDoc(chaletOf('assistant-1'), { reservations: arrayUnion({ customerName }) });
  }

  const deleteReservation = async (uid, reservationIndex) => {
    const docSnap = await getDoc(chaletOf(uid));
    const updated = docSnap.data().reservations.filter((_, index) => index !== reservationIndex);
    await updateDoc(chaletOf(uid), { reservations: updated });
  };
  // Both see "first" at the top of their screen and tap it, one shortly after the other.
  await deleteReservation('assistant-1', 0);
  await deleteReservation('assistant-2', 0);

  const left = (await getDoc(chaletOf('assistant-1'))).data().reservations.map(({ customerName }) => customerName);
  expect(left).toEqual(['third']); // "second" is gone and nobody cancelled it
  await old.stop();
});

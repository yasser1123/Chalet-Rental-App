// The main promise of this app: two people can never book the same night, even at the same second.
import { arrayUnion, collection, doc, getDoc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { bookStay } from '../../src/data/bookings';
import { checkBookingForm } from '../../src/domain/booking';
import { addDays, listNights, nightsByMonth } from '../../src/domain/dates';
import { PUBLIC_CHALET, bookingForm, calendarOf, chalet, nightsBookedTwice, startDatabase } from './support';

const CLIENTS = 20;
const ROUNDS = 10;
const rounds = Array.from({ length: ROUNDS }, (_, i) => i + 1);
const clients = Array.from({ length: CLIENTS }, (_, i) => `assistant-${i + 1}`);

/** Lets every client book at the same moment and tells who succeeded and why the others did not. */
async function race(book) {
  const results = await Promise.allSettled(clients.map((uid, i) => book(uid, i)));
  return {
    winners: clients.filter((_, i) => results[i].status === 'fulfilled'),
    reasons: results.filter(({ status }) => status === 'rejected').map(({ reason }) => reason.code),
  };
}

describe(`${CLIENTS} clients book at the same moment`, () => {
  let database;
  let connections;

  beforeAll(async () => {
    database = await startDatabase('race');
    // Every client has a connection of its own, like 20 phones.
    connections = Object.fromEntries(clients.map((uid) => [uid, database.as(uid)]));
  });
  beforeEach(() => database.reset({ assistants: CLIENTS }));
  afterAll(() => database.stop());

  test.each(rounds)('the same week, with the app: exactly one wins (round %i)', async () => {
    const { winners, reasons } = await race((uid) => bookStay(connections[uid], uid, PUBLIC_CHALET, bookingForm()));

    expect(winners).toHaveLength(1);
    // Everybody else is told that the dates are taken, not that something went wrong.
    expect(reasons).toEqual(Array(CLIENTS - 1).fill('dates-taken'));

    const { reservations, nights } = await database.bookingsOf(PUBLIC_CHALET);
    expect(reservations.map(({ createdBy }) => createdBy)).toEqual(winners);
    expect(nights).toEqual(calendarOf(reservations));
    expect(Object.keys(nights)).toEqual(listNights('2027-07-01', '2027-07-08'));
  });

  test.each(rounds)('the same week, without the check in the app: the database lets one in (round %i)', async () => {
    // A client that never looks whether the week is free and simply writes.
    const { winners, reasons } = await race((uid) => {
      const db = connections[uid];
      const { booking } = checkBookingForm(bookingForm());
      const reservation = doc(collection(db, 'chalets', PUBLIC_CHALET, 'reservations'));
      const batch = writeBatch(db);
      batch.set(reservation, { ...booking, createdBy: uid, createdAt: serverTimestamp() });
      nightsByMonth(booking.checkIn, booking.checkOut).forEach(({ month, days }) => {
        const nights = Object.fromEntries(days.map((day) => [day, reservation.id]));
        const monthRef = doc(db, 'chalets', PUBLIC_CHALET, 'months', month);
        batch.set(monthRef, { nights, lastReservationId: reservation.id }, { merge: true });
      });
      return batch.commit();
    });

    expect(winners).toHaveLength(1);
    expect(reasons).toEqual(Array(CLIENTS - 1).fill('permission-denied'));

    const { reservations, nights } = await database.bookingsOf(PUBLIC_CHALET);
    expect(reservations.map(({ createdBy }) => createdBy)).toEqual(winners);
    expect(nights).toEqual(calendarOf(reservations));
  });

  test('stays that overlap in many ways: no night is booked twice and nothing is lost', async () => {
    // Client 1 wants 25 to 29 July, client 2 wants 26 to 31 July, and so on into August.
    const { winners, reasons } = await race((uid, i) => {
      const checkIn = addDays('2027-07-25', i);
      return bookStay(connections[uid], uid, PUBLIC_CHALET, bookingForm({ checkIn, checkOut: addDays(checkIn, 4 + (i % 3)) }));
    });

    const { reservations, nights } = await database.bookingsOf(PUBLIC_CHALET);
    expect(reservations.map(({ createdBy }) => createdBy).sort()).toEqual([...winners].sort());
    expect(nightsBookedTwice(reservations)).toEqual([]);
    expect(nights).toEqual(calendarOf(reservations));
    expect(winners.length).toBeGreaterThan(1);
    expect(new Set(reasons)).toEqual(new Set(['dates-taken']));
  });
});

describe('five clients want different nights of the same month at the same moment', () => {
  test('all five get their booking', async () => {
    const database = await startDatabase('race-apart');
    await database.reset({ assistants: 5 });
    const results = await Promise.allSettled(
      clients.slice(0, 5).map((uid, i) => {
        const checkIn = addDays('2027-07-01', i * 3);
        return bookStay(database.as(uid), uid, PUBLIC_CHALET, bookingForm({ checkIn, checkOut: addDays(checkIn, 3) }));
      }),
    );
    expect(results.map(({ status, reason }) => reason?.code ?? status)).toEqual(Array(5).fill('fulfilled'));

    const { reservations, nights } = await database.bookingsOf(PUBLIC_CHALET);
    expect(reservations).toHaveLength(5);
    expect(nights).toEqual(calendarOf(reservations));
    await database.stop();
  });
});

// The control group. The same race against the way this app saved a booking before, copied from
// app/submitReservationScreen.jsx at commit 9f74450. It shows that the race above can fail.
describe('the old design, for comparison', () => {
  test(`all ${CLIENTS} clients book the same week and nobody is refused`, async () => {
    const openToEveryoneSignedIn = `rules_version = '2';
      service cloud.firestore { match /databases/{database}/documents {
        match /{document=**} { allow read, write: if request.auth != null; } } }`;
    const database = await startDatabase('race-old-design', openToEveryoneSignedIn);
    const admin = database.as('admin');
    await setDoc(doc(admin, 'chalets', PUBLIC_CHALET), chalet());

    const { winners } = await race((uid) =>
      updateDoc(doc(database.as(uid), 'chalets', PUBLIC_CHALET), {
        reservations: arrayUnion({
          rentStartDate: new Date('2027-07-01T12:00:00Z').toISOString(),
          rentEndDate: new Date('2027-07-08T12:00:00Z').toISOString(),
          customerName: uid,
          customerPhone: '01000000000',
          numberOfPeople: '4',
          notes: '',
        }),
      }),
    );
    expect(winners).toHaveLength(CLIENTS);

    const { reservations } = (await getDoc(doc(admin, 'chalets', PUBLIC_CHALET))).data();
    const stays = reservations.map(({ rentStartDate, rentEndDate }) => ({
      checkIn: rentStartDate.slice(0, 10),
      checkOut: rentEndDate.slice(0, 10),
    }));
    expect(nightsBookedTwice(stays)).toEqual(listNights('2027-07-01', '2027-07-08'));
    await database.stop();
  });
});

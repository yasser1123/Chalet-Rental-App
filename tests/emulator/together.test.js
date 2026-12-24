// A reservation and its nights belong together. These tests write to the database directly, like an
// old or a broken app would, and the rules have to refuse everything that does not add up.
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { deleteDoc, deleteField, doc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { bookStay, cancelBooking } from '../../src/data/bookings';
import { addDays, nightsByMonth } from '../../src/domain/dates';
import { PUBLIC_CHALET, bookingForm, calendarOf, chalet, startDatabase } from './support';

let database;
let db;

beforeAll(async () => {
  database = await startDatabase('together');
  db = database.as('assistant-1');
});
beforeEach(() => database.reset());
afterAll(() => database.stop());

const at = (...path) => doc(db, 'chalets', PUBLIC_CHALET, ...path);

const reservation = (changes = {}) => ({
  checkIn: '2027-07-01',
  checkOut: '2027-07-04',
  customerName: 'ضيف تجريبي',
  customerPhone: '01000000000',
  numberOfPeople: 4,
  notes: '',
  createdBy: 'assistant-1',
  createdAt: serverTimestamp(),
  ...changes,
});

/** Writes a reservation and any month records in one go, without asking the app's own checks. */
function write({ id = 'mine', booking = reservation(), months = {}, merge = true }) {
  const batch = writeBatch(db);
  if (booking) batch.set(at('reservations', id), booking);
  Object.entries(months).forEach(([month, nights]) => {
    batch.set(at('months', month), { nights, lastReservationId: id }, { merge });
  });
  return batch.commit();
}

const nightsFor = (id, days) => Object.fromEntries(days.map((day) => [day, id]));
const daysOf = (length) => Array.from({ length }, (_, i) => String(i + 1).padStart(2, '0'));
const JULY = nightsFor('mine', ['01', '02', '03']);

test('a reservation with exactly its nights is accepted', async () => {
  await assertSucceeds(write({ months: { '2027-07': JULY } }));
});

describe('a new reservation is refused', () => {
  test.each([
    ['without any night', {}],
    ['without its first night', { '2027-07': nightsFor('mine', ['02', '03']) }],
    ['without a night in the middle', { '2027-07': nightsFor('mine', ['01', '03']) }],
    ['without its last night', { '2027-07': nightsFor('mine', ['01', '02']) }],
    ['with one night too many', { '2027-07': nightsFor('mine', ['01', '02', '03', '04']) }],
    ['with the right number of nights on the wrong days', { '2027-07': nightsFor('mine', ['02', '03', '04']) }],
    ['with nights in another month', { '2027-08': JULY }],
    ['with an extra month', { '2027-07': JULY, '2027-08': JULY }],
    ['with all of the next month as well', { '2027-07': JULY, '2027-08': nightsFor('mine', daysOf(31)) }],
    ['with all of the month before as well', { '2027-07': JULY, '2027-06': nightsFor('mine', daysOf(30)) }],
    ['with nights in the name of another reservation', { '2027-07': nightsFor('another', ['01', '02', '03']) }],
    ['with one night in the name of another reservation', { '2027-07': { ...JULY, '02': 'another' } }],
    ['with nights that are not text', { '2027-07': { '01': true, '02': true, '03': true } }],
  ])('%s', async (_, months) => {
    await assertFails(write({ months }));
  });

  test('when its nights are written one moment before it', async () => {
    await assertFails(write({ booking: null, months: { '2027-07': JULY } }));
  });

  test('when its nights are written to another chalet', async () => {
    await database.withoutRules((open) => setDoc(doc(open, 'chalets', 'second'), chalet()));
    const batch = writeBatch(db);
    batch.set(at('reservations', 'mine'), reservation());
    batch.set(doc(db, 'chalets', 'second', 'months', '2027-07'), { nights: JULY, lastReservationId: 'mine' });
    await assertFails(batch.commit());
  });

  test('when the chalet does not exist, even for the admin', async () => {
    await assertFails(bookStay(database.as('admin'), 'admin', 'no-such-chalet', bookingForm()));
  });

  test('when it also writes a month that is not in any calendar', async () => {
    const booking = reservation({ checkIn: '2027-07-30', checkOut: '2027-08-02' });
    const months = { '2027-07': nightsFor('mine', ['30', '31']), '2027-08': nightsFor('mine', ['01']) };
    // As text, '2027-07x' stands between July and August, so it passes for a month in the middle of the stay.
    await assertFails(write({ booking, months: { ...months, '2027-07x': nightsFor('mine', daysOf(31)) } }));
    await assertSucceeds(write({ booking, months }));
  });

  test('when the month record carries something else, such as a name', async () => {
    const batch = writeBatch(db);
    batch.set(at('reservations', 'mine'), reservation());
    batch.set(at('months', '2027-07'), { nights: JULY, lastReservationId: 'mine', customerName: 'ضيف' });
    await assertFails(batch.commit());
  });
});

describe('a reservation with wrong details is refused', () => {
  test.each([
    ['an end before the start', { checkIn: '2027-07-04', checkOut: '2027-07-01' }],
    ['an end on the start day', { checkOut: '2027-07-01' }],
    ['a start that is not a real day', { checkIn: '2027-06-31' }],
    ['an end that is not a real day', { checkOut: '2027-07-32' }],
    ['a date in another form', { checkOut: '4/7/2027' }],
    ['a date with a time', { checkOut: '2027-07-04T00:00:00.000Z' }],
    ['a start with a time', { checkIn: '2027-07-01T00:00:00.000Z' }],
    ['a date that is not text', { checkOut: new Date('2027-07-04') }],
    ['an empty name', { customerName: '' }],
    ['a name that is not text', { customerName: 5 }],
    ['a list as the name', { customerName: ['x'] }], // a list has a size too, like text
    ['an endless name', { customerName: 'a'.repeat(101) }],
    ['an empty phone', { customerPhone: '' }],
    ['a phone with letters', { customerPhone: '0100000000a' }],
    ['a phone that is a number', { customerPhone: 1000000000 }],
    ['no people', { numberOfPeople: 0 }],
    ['too many people', { numberOfPeople: 101 }],
    ['half a person', { numberOfPeople: 2.5 }],
    ['people as text', { numberOfPeople: '4' }],
    ['notes that are not text', { notes: null }],
    ['a list as the notes', { notes: ['x'] }],
    ['endless notes', { notes: 'a'.repeat(1001) }],
    ['the name of someone else as the one who booked', { createdBy: 'admin' }],
    ['a made-up booking time', { createdAt: new Date('2020-01-01') }],
    ['an unknown field', { paid: true }],
    ['a missing field', { notes: deleteField() }],
  ])('%s', async (_, changes) => {
    // merge, because deleteField() is only allowed in a merging write
    const batch = writeBatch(db);
    batch.set(at('reservations', 'mine'), reservation(changes), { merge: true });
    batch.set(at('months', '2027-07'), { nights: JULY, lastReservationId: 'mine' });
    await assertFails(batch.commit());
  });
});

test('an end in a thirteenth month is refused, although it counts as two nights', async () => {
  const months = { '2027-12': nightsFor('mine', ['30', '31']) };
  await assertFails(write({ booking: reservation({ checkIn: '2027-12-30', checkOut: '2027-13-01' }), months }));
  await assertSucceeds(write({ booking: reservation({ checkIn: '2027-12-30', checkOut: '2028-01-01' }), months }));
});

describe('a booking that is already there', () => {
  let existing;
  beforeEach(async () => {
    existing = await bookStay(db, 'assistant-1', PUBLIC_CHALET, bookingForm({ checkIn: '2027-07-01', checkOut: '2027-07-04' }));
  });
  afterEach(async () => {
    // Whatever was tried, the booking still stands on its nights.
    const { reservations, nights } = await database.bookingsOf(PUBLIC_CHALET);
    expect(reservations.find(({ id }) => id === existing)).toMatchObject({ checkIn: '2027-07-01', checkOut: '2027-07-04' });
    expect(nights).toMatchObject(nightsFor(existing, ['2027-07-01', '2027-07-02', '2027-07-03']));
  });

  test.each([true, false])('keeps its nights when another one is written over it (merge: %s)', async (merge) => {
    await assertFails(write({ months: { '2027-07': JULY }, merge }));
  });

  test('keeps its nights when another one takes only one of them', async () => {
    await assertFails(
      write({ booking: reservation({ checkIn: '2027-07-03', checkOut: '2027-07-06' }), months: { '2027-07': nightsFor('mine', ['03', '04', '05']) } }),
    );
  });

  test('cannot be pushed out by a booking that only claims the free nights', async () => {
    await assertFails(
      write({ booking: reservation({ checkIn: '2027-07-03', checkOut: '2027-07-06' }), months: { '2027-07': nightsFor('mine', ['04', '05']) } }),
    );
  });

  test('does not disappear when a booking replaces the whole month', async () => {
    await assertFails(
      write({ booking: reservation({ checkIn: '2027-07-10', checkOut: '2027-07-12' }), months: { '2027-07': nightsFor('mine', ['10', '11']) }, merge: false }),
    );
  });

  test('cannot be swapped for another one in a single write', async () => {
    const batch = writeBatch(db);
    batch.delete(at('reservations', existing));
    batch.set(at('reservations', 'mine'), reservation());
    batch.set(at('months', '2027-07'), { nights: JULY, lastReservationId: 'mine' });
    await assertFails(batch.commit());
  });

  test('cannot lose its nights while it stays', async () => {
    await assertFails(updateDoc(at('months', '2027-07'), { nights: {}, lastReservationId: existing }));
  });

  test('cannot be deleted while its nights stay blocked', async () => {
    await assertFails(deleteDoc(at('reservations', existing)));
  });

  test('cannot be deleted with only some of its nights given back', async () => {
    const batch = writeBatch(db);
    batch.delete(at('reservations', existing));
    batch.update(at('months', '2027-07'), { 'nights.01': deleteField(), lastReservationId: existing });
    await assertFails(batch.commit());
  });

  test('cannot be moved to other dates', async () => {
    await assertFails(updateDoc(at('reservations', existing), { checkOut: '2027-07-06' }));
  });

  test('does not let in a reservation of no nights at all, which would block nothing and still be listed', async () => {
    // The month has to be there already: only then do its zero nights add up.
    await assertFails(write({ booking: reservation({ checkIn: '2027-07-10', checkOut: '2027-07-10' }) }));
  });

  test('is not touched when another booking is cancelled', async () => {
    const other = await bookStay(db, 'assistant-1', PUBLIC_CHALET, bookingForm({ checkIn: '2027-07-10', checkOut: '2027-07-12' }));
    // Cancelling the other one and giving back one night of this one as well.
    const batch = writeBatch(db);
    batch.delete(at('reservations', other));
    batch.update(at('months', '2027-07'), {
      'nights.10': deleteField(),
      'nights.11': deleteField(),
      'nights.03': deleteField(),
      lastReservationId: other,
    });
    await assertFails(batch.commit());

    expect(await cancelBooking(db, PUBLIC_CHALET, other)).toBe(true);
  });

  test('does not lose a night to someone else when another booking is cancelled', async () => {
    const other = await bookStay(db, 'assistant-1', PUBLIC_CHALET, bookingForm({ checkIn: '2027-07-10', checkOut: '2027-07-12' }));
    const batch = writeBatch(db);
    batch.delete(at('reservations', other));
    batch.update(at('months', '2027-07'), {
      'nights.10': deleteField(),
      'nights.11': deleteField(),
      'nights.03': 'someone-else',
      lastReservationId: other,
    });
    await assertFails(batch.commit());
  });
});

test('cancelling a booking cannot free another month, even one that is booked from its first to its last night', async () => {
  const july = await bookStay(db, 'assistant-1', PUBLIC_CHALET, bookingForm({ checkIn: '2027-07-01', checkOut: '2027-07-04' }));
  const august = await bookStay(db, 'assistant-1', PUBLIC_CHALET, bookingForm({ checkIn: '2027-08-01', checkOut: '2027-09-01' }));
  const batch = writeBatch(db);
  batch.delete(at('reservations', july));
  batch.set(at('months', '2027-07'), { nights: {}, lastReservationId: july });
  batch.set(at('months', '2027-08'), { nights: {}, lastReservationId: july });
  await assertFails(batch.commit());

  const { nights } = await database.bookingsOf(PUBLIC_CHALET);
  expect(Object.values(nights).filter((id) => id === august)).toHaveLength(31);
});

test('cancelling a booking cannot write to a month it has no nights in', async () => {
  const july = await bookStay(db, 'assistant-1', PUBLIC_CHALET, bookingForm({ checkIn: '2027-07-01', checkOut: '2027-07-04' }));
  const batch = writeBatch(db);
  batch.delete(at('reservations', july));
  batch.set(at('months', '2027-07'), { nights: {}, lastReservationId: july });
  batch.set(at('months', '2027-11'), { nights: {}, lastReservationId: july });
  await assertFails(batch.commit());
});

test('a cancelled reservation cannot come back without its nights', async () => {
  await write({ months: { '2027-07': JULY } });
  expect(await cancelBooking(db, PUBLIC_CHALET, 'mine')).toBe(true);
  await assertFails(write({ months: {} }));
  await assertSucceeds(write({ months: { '2027-07': JULY } }));
});

test('a reservation that lost its nights, for example by hand in the console, cannot take nights again', async () => {
  await write({ months: { '2027-07': JULY } });
  await database.withoutRules((open) => setDoc(doc(open, 'chalets', PUBLIC_CHALET, 'months', '2027-07'), { nights: {}, lastReservationId: 'mine' }));
  await assertFails(write({ booking: null, months: { '2027-07': JULY } }));
  // It can be cancelled, and then the nights are free for a new booking.
  await assertSucceeds(deleteDoc(at('reservations', 'mine')));
  await assertSucceeds(write({ id: 'next', months: { '2027-07': nightsFor('next', ['01', '02', '03']) } }));
});

describe('long stays', () => {
  test.each([
    [30, '2027-01-05', 2],
    [30, '2027-01-31', 3], // 31 January, all of February, 1 March
    [31, '2027-07-01', 1],
    [60, '2027-01-31', 3],
    [60, '2027-07-15', 3],
    [60, '2027-11-15', 3], // over the end of the year
  ])('%i nights from %s, in %i months', async (nights, checkIn, months) => {
    const checkOut = addDays(checkIn, nights);
    expect(nightsByMonth(checkIn, checkOut)).toHaveLength(months);

    const id = await bookStay(db, 'assistant-1', PUBLIC_CHALET, bookingForm({ checkIn, checkOut }));
    const { reservations, nights: calendar } = await database.bookingsOf(PUBLIC_CHALET);
    expect(calendar).toEqual(calendarOf(reservations));
    expect(Object.keys(calendar)).toHaveLength(nights);

    expect(await cancelBooking(db, PUBLIC_CHALET, id)).toBe(true);
    expect(await database.bookingsOf(PUBLIC_CHALET)).toEqual({ reservations: [], nights: {} });
  });

  test('61 nights are refused by the database too', async () => {
    const checkOut = addDays('2027-07-01', 61);
    const months = Object.fromEntries(
      nightsByMonth('2027-07-01', checkOut).map(({ month, days }) => [month, nightsFor('mine', days)]),
    );
    await assertFails(write({ booking: reservation({ checkOut }), months }));
  });

  test('a long stay cannot leave out the month in the middle', async () => {
    const booking = reservation({ checkIn: '2027-01-31', checkOut: '2027-03-02' });
    const months = Object.fromEntries(
      nightsByMonth('2027-01-31', '2027-03-02').map(({ month, days }) => [month, nightsFor('mine', days)]),
    );
    const { '2027-02': february, ...withoutFebruary } = months;
    expect(Object.keys(february)).toHaveLength(28);
    await assertFails(write({ booking, months: withoutFebruary }));
    await assertSucceeds(write({ booking, months }));
  });
});

test('one stay may start on the day the other one ends', async () => {
  const first = await bookStay(db, 'assistant-1', PUBLIC_CHALET, bookingForm({ checkIn: '2027-07-01', checkOut: '2027-07-04' }));
  const second = await bookStay(db, 'assistant-1', PUBLIC_CHALET, bookingForm({ checkIn: '2027-07-04', checkOut: '2027-07-06' }));
  const { nights } = await database.bookingsOf(PUBLIC_CHALET);
  expect(nights).toEqual({
    ...nightsFor(first, ['2027-07-01', '2027-07-02', '2027-07-03']),
    ...nightsFor(second, ['2027-07-04', '2027-07-05']),
  });
});

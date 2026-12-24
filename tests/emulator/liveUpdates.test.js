// Two assistants look at the same chalet. What one does, the other sees without a refresh.
import { doc, updateDoc } from 'firebase/firestore';
import { bookStay, cancelBooking, watchBookedNights, watchReservations } from '../../src/data/bookings';
import { addChalet, watchChalet, watchChalets, watchOwnerContact } from '../../src/data/chalets';
import { createProfile, watchProfile } from '../../src/data/users';
import { PUBLIC_CHALET, bookingForm, startDatabase } from './support';

let database;
let stops;

beforeAll(async () => {
  database = await startDatabase('live');
});
beforeEach(async () => {
  stops = [];
  await database.reset({ assistants: 2 });
});
afterEach(() => stops.forEach((stop) => stop()));
afterAll(() => database.stop());

/** Starts a watch function and returns a way to wait until it reports what we expect. */
function follow(watch, ...args) {
  let latest;
  let failure;
  let check = () => {};
  stops.push(
    watch(
      ...args,
      (value) => {
        latest = value;
        check();
      },
      (error) => {
        failure = error;
        check();
      },
    ),
  );
  return (expectation) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        try {
          expectation(latest);
          resolve(latest);
        } catch (error) {
          reject(failure ?? error);
        }
      }, 5000);
      check = () => {
        if (failure) return;
        try {
          expectation(latest);
          clearTimeout(timer);
          resolve(latest);
        } catch {
          // not yet
        }
      };
      check();
    });
}

test('a booking and its cancellation reach the calendar and the list of the other assistant', async () => {
  const first = database.as('assistant-1');
  const second = database.as('assistant-2');
  const nights = follow(watchBookedNights, second, PUBLIC_CHALET);
  const reservations = follow(watchReservations, second, PUBLIC_CHALET);
  await nights((value) => expect(value).toEqual({}));
  await reservations((value) => expect(value).toEqual([]));

  const later = await bookStay(first, 'assistant-1', PUBLIC_CHALET, bookingForm({ checkIn: '2027-07-30', checkOut: '2027-08-02' }));
  const earlier = await bookStay(first, 'assistant-1', PUBLIC_CHALET, bookingForm({ checkIn: '2027-07-01', checkOut: '2027-07-02' }));
  await nights((value) =>
    expect(value).toEqual({ '2027-07-01': earlier, '2027-07-30': later, '2027-07-31': later, '2027-08-01': later }),
  );
  await reservations((value) => expect(value.map(({ id }) => id)).toEqual([earlier, later]));

  await cancelBooking(first, PUBLIC_CHALET, later);
  await nights((value) => expect(value).toEqual({ '2027-07-01': earlier }));
  await reservations((value) => expect(value.map(({ id }) => id)).toEqual([earlier]));
});

test('a customer sees the booked nights without any detail about the guest', async () => {
  const id = await bookStay(database.as('assistant-1'), 'assistant-1', PUBLIC_CHALET, bookingForm({ checkOut: '2027-07-02' }));
  const nights = follow(watchBookedNights, database.as('customer'), PUBLIC_CHALET);
  await nights((value) => expect(value).toEqual({ '2027-07-01': id }));
});

test('a new public chalet appears for everyone, a hidden one only for the admin', async () => {
  const admin = database.as('admin');
  const forAdmin = follow(watchChalets, admin, true);
  const forCustomer = follow(watchChalets, database.as('customer'), false);
  await forAdmin((value) => expect(value).toHaveLength(2));
  await forCustomer((value) => expect(value.map(({ id }) => id)).toEqual([PUBLIC_CHALET]));

  const form = { name: 'جديد', price: '1', ownerContact: '01000000000' };
  const visible = await addChalet(admin, { ...form, isPublic: true });
  await addChalet(admin, { ...form, isPublic: false });
  await forAdmin((value) => expect(value).toHaveLength(4));
  await forCustomer((value) => expect(value.map(({ id }) => id).sort()).toEqual([PUBLIC_CHALET, visible].sort()));
});

test('two chalets with the same name are still two chalets', async () => {
  const admin = database.as('admin');
  const same = { name: 'نفس الاسم', isPublic: true };
  const first = await addChalet(admin, { ...same, price: '100' });
  const second = await addChalet(admin, { ...same, price: '200' });
  const customer = database.as('customer');
  await follow(watchChalet, customer, first)((value) => expect(value).toMatchObject({ id: first, price: 100 }));
  await follow(watchChalet, customer, second)((value) => expect(value).toMatchObject({ id: second, price: 200 }));
});

test('a chalet that does not exist is null, and the owner phone reaches staff', async () => {
  await follow(watchChalet, database.as('admin'), 'no-such-chalet')((value) => expect(value).toBeNull());
  await follow(watchOwnerContact, database.as('assistant-1'), PUBLIC_CHALET)((value) => expect(value).toBe('01100000000'));
});

test('a new account sees its name at once, and its role as soon as it is given', async () => {
  const db = database.as('new');
  const profile = follow(watchProfile, db, 'new');
  await profile((value) => expect(value).toBeNull());
  await createProfile(db, { uid: 'new', email: 'new@example.com' }, ' موظف جديد ');
  await profile((value) => expect(value).toEqual({ username: 'موظف جديد', email: 'new@example.com' }));
  await database.withoutRules((open) => updateDoc(doc(open, 'users', 'new'), { role: 'assistant' }));
  await profile((value) => expect(value.role).toBe('assistant'));
});

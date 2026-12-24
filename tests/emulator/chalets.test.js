import { assertFails } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { bookStay, cancelBooking } from '../../src/data/bookings';
import { addChalet, deleteChalet, updateChalet } from '../../src/data/chalets';
import { HIDDEN_CHALET, PUBLIC_CHALET, bookingForm, chalet, startDatabase } from './support';

let database;
let admin;

beforeAll(async () => {
  database = await startDatabase('chalets');
  admin = database.as('admin');
});
beforeEach(() => database.reset());
afterAll(() => database.stop());

const form = (changes = {}) => ({
  name: 'شاليه جديد',
  description: '',
  price: '٢٠٠٠',
  resort: '',
  ownerContact: '01000000000',
  isPublic: true,
  ...changes,
});
const read = (...path) => database.withoutRules(async (db) => (await getDoc(doc(db, 'chalets', ...path))).data());

test("a new chalet keeps the owner's phone out of the public record", async () => {
  const id = await addChalet(admin, form());
  expect(await read(id)).toEqual({
    name: 'شاليه جديد',
    description: '',
    price: 2000,
    resort: '',
    isPublic: true,
    createdAt: expect.anything(),
  });
  expect(await read(id, 'private', 'owner')).toEqual({ ownerContact: '01000000000' });
});

test('a chalet without a name is not saved and the form learns why', async () => {
  await expect(addChalet(admin, form({ name: ' ' }))).rejects.toMatchObject({
    code: 'invalid-form',
    details: { name: 'missing' },
  });
});

test('editing changes both records and keeps the date it was added', async () => {
  const before = await read(PUBLIC_CHALET);
  await updateChalet(admin, PUBLIC_CHALET, form({ name: before.name, price: '1750', ownerContact: '01211111111' }));
  expect(await read(PUBLIC_CHALET)).toMatchObject({ price: 1750, createdAt: before.createdAt });
  expect(await read(PUBLIC_CHALET, 'private', 'owner')).toEqual({ ownerContact: '01211111111' });
});

describe('the public record refuses', () => {
  test.each([
    ["the owner's phone", { ownerContact: '01000000000' }],
    ['a list of reservations, the way the old app saved them', { reservations: [{ customerName: 'ضيف' }] }],
    ['an empty name', { name: '' }],
    ['a name that is not text', { name: 5 }],
    ['a list as the name', { name: ['x'] }], // a list has a size too, like text
    ['an endless name', { name: 'a'.repeat(101) }],
    ['a price as text', { price: '1500' }],
    ['a price below zero', { price: -1 }],
    ['an endless description', { description: 'a'.repeat(5001) }],
    ['a description that is not text', { description: null }],
    ['a list as the description', { description: ['x'] }],
    ['an endless resort', { resort: 'a'.repeat(101) }],
    ['a resort that is not text', { resort: 5 }],
    ['a list as the resort', { resort: ['x'] }],
    ['a "public" that is not yes or no', { isPublic: 'yes' }],
  ])('%s', async (_, changes) => {
    await assertFails(setDoc(doc(admin, 'chalets', 'new'), chalet({ createdAt: serverTimestamp(), ...changes })));
    await assertFails(updateDoc(doc(admin, 'chalets', PUBLIC_CHALET), changes));
  });

  test('a made-up or changed creation time', async () => {
    await assertFails(setDoc(doc(admin, 'chalets', 'new'), chalet({ createdAt: new Date('2020-01-01') })));
    await assertFails(updateDoc(doc(admin, 'chalets', PUBLIC_CHALET), { createdAt: serverTimestamp() }));
  });

  test('a creation time that is not a time, even when the record already has it', async () => {
    await database.withoutRules((db) => updateDoc(doc(db, 'chalets', PUBLIC_CHALET), { createdAt: '2026-01-01' }));
    await assertFails(updateDoc(doc(admin, 'chalets', PUBLIC_CHALET), { price: 2000 }));
  });

  test("anything but the phone in the owner's record", async () => {
    const owner = doc(admin, 'chalets', PUBLIC_CHALET, 'private', 'owner');
    await assertFails(setDoc(owner, { ownerContact: '0', customerName: 'ضيف' }));
    await assertFails(setDoc(owner, { ownerContact: 0 }));
    await assertFails(setDoc(owner, { ownerContact: ['0'] }));
    await assertFails(setDoc(owner, { ownerContact: '1'.repeat(101) }));
  });
});

test('deleting a chalet deletes its bookings, its calendar and the phone, and nothing else', async () => {
  await bookStay(admin, 'admin', PUBLIC_CHALET, bookingForm());
  await bookStay(admin, 'admin', PUBLIC_CHALET, bookingForm({ checkIn: '2027-07-30', checkOut: '2027-08-02' }));
  await cancelBooking(admin, PUBLIC_CHALET, await bookStay(admin, 'admin', PUBLIC_CHALET, bookingForm({ checkIn: '2027-10-01', checkOut: '2027-10-02' })));
  await bookStay(admin, 'admin', HIDDEN_CHALET, bookingForm());
  // Bookings that the migration set aside hold names and phones too.
  await database.withoutRules((db) => setDoc(doc(db, 'chalets', PUBLIC_CHALET, 'private', 'oldBookings'), { bookings: [{ customerName: 'ضيف' }] }));

  await deleteChalet(admin, PUBLIC_CHALET);

  await database.withoutRules(async (db) => {
    expect((await getDocs(collection(db, 'chalets'))).docs.map(({ id }) => id)).toEqual([HIDDEN_CHALET]);
    for (const part of ['reservations', 'months', 'private']) {
      expect((await getDocs(collection(db, 'chalets', PUBLIC_CHALET, part))).size).toBe(0);
    }
  });
  expect((await database.bookingsOf(HIDDEN_CHALET)).reservations).toHaveLength(1);
});

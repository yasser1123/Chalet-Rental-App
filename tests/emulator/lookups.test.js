// Firestore refuses a write of several records that needs more than 20 lookups (get, getAfter,
// exists, existsAfter), or more than 10 for one record. The same lookup may be counted once when it
// is repeated, but nothing here relies on that: this test counts every single one.
import { readFileSync } from 'node:fs';
import { deleteField, doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { nightsByMonth } from '../../src/domain/dates';
import { PUBLIC_CHALET, startDatabase } from './support';

const { host, port } = JSON.parse(readFileSync('firebase.json', 'utf8')).emulators.firestore;

let database;
beforeAll(async () => {
  database = await startDatabase('lookups');
});
beforeEach(() => database.reset());
afterAll(() => database.stop());

/** How many lookups the rules have made so far, from the emulator's own report on the rules. */
async function lookupsSoFar() {
  const response = await fetch(`http://${host}:${port}/emulator/v1/projects/demo-chalet-lookups:ruleCoverage`);
  const { rules, report } = await response.json();
  const text = rules.files[0].content;
  const counts = {}; // by place in the file, because the report can name one place twice

  const visit = ({ sourcePosition = {}, values = [], children = [] }) => {
    const { currentOffset: start = 0, endOffset: end = 0 } = sourcePosition;
    const isLookup = /^(get|getAfter|exists|existsAfter)\(/.test(text.slice(start));
    // `get(path).data.x` starts at the same place as `get(path)`. The shortest one is the lookup.
    if (isLookup && !(counts[start]?.end < end)) {
      // The emulator first goes through the rules without any data. Those steps have no value.
      const real = values.filter(({ value = {} }) => Object.keys(value).some((type) => type !== 'undefined'));
      counts[start] = { end, count: real.reduce((sum, { count }) => sum + count, 0) };
    }
    children.forEach(visit);
  };
  report.forEach(visit);
  return Object.values(counts).reduce((sum, { count }) => sum + count, 0);
}

async function countLookups(action) {
  const before = await lookupsSoFar();
  await action();
  return (await lookupsSoFar()) - before;
}

/** Books and cancels as an assistant without reading anything, so only the writes are counted. */
async function lookupsFor(checkIn, checkOut) {
  const db = database.as('assistant-1');
  const reservation = doc(db, 'chalets', PUBLIC_CHALET, 'reservations', 'mine');
  const months = nightsByMonth(checkIn, checkOut).map(({ month, days }) => ({ ref: doc(db, 'chalets', PUBLIC_CHALET, 'months', month), days }));

  const book = writeBatch(db);
  book.set(reservation, {
    checkIn,
    checkOut,
    customerName: 'ضيف',
    customerPhone: '01000000000',
    numberOfPeople: 2,
    notes: '',
    createdBy: 'assistant-1',
    createdAt: serverTimestamp(),
  });
  months.forEach(({ ref, days }) => book.set(ref, { nights: Object.fromEntries(days.map((day) => [day, 'mine'])), lastReservationId: 'mine' }));

  const cancel = writeBatch(db);
  cancel.delete(reservation);
  months.forEach(({ ref, days }) => cancel.update(ref, { ...Object.fromEntries(days.map((day) => [`nights.${day}`, deleteField()])), lastReservationId: 'mine' }));

  return { book: await countLookups(() => book.commit()), cancel: await countLookups(() => cancel.commit()) };
}

// A month needs 4, for booking and for cancelling. A new reservation needs 3 and one more for each
// of its months, a cancelled one 2 and one more for each month. So no record comes near 10.
test('a stay in one month', async () => {
  expect(await lookupsFor('2027-07-01', '2027-07-08')).toEqual({ book: 4 + 4, cancel: 4 + 3 });
});

test('the longest stay, 60 nights in three months, stays under 20', async () => {
  expect(await lookupsFor('2027-01-31', '2027-04-01')).toEqual({ book: 3 * 4 + 6, cancel: 3 * 4 + 5 });
});

// A broken or hostile app with staff rights writes hundreds of almost correct bookings and
// cancellations straight to the database. Whatever the rules let through, the data has to stay sound:
// every reservation holds exactly its own nights, and no night belongs to nobody or to two.
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { addDays, nightsByMonth } from '../../src/domain/dates';
import { PUBLIC_CHALET, calendarOf, nightsBookedTwice, startDatabase } from './support';

const ATTEMPTS = 600;
const SEED = Number(process.env.HOSTILE_SEED ?? 20261224);

/** Small seeded random numbers, so that a failure can be repeated. */
function randomFrom(seed) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    below: (max) => Math.floor(next() * max),
    chance: (probability) => next() < probability,
    pick: (list) => list[Math.floor(next() * list.length)],
  };
}

const allDays = Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0'));
const MONTHS = [
  nightsByMonth('2027-01-01', '2027-02-01'),
  nightsByMonth('2027-02-01', '2027-03-01'),
  nightsByMonth('2027-03-01', '2027-04-01'),
  nightsByMonth('2027-04-01', '2027-05-01'),
];

test(`after ${ATTEMPTS} almost correct writes the calendar and the reservations still agree`, async () => {
  const random = randomFrom(SEED);
  const database = await startDatabase('hostile');
  await database.reset();
  const db = database.as('assistant-1');
  const at = (...path) => doc(db, 'chalets', PUBLIC_CHALET, ...path);

  let stored = []; // the reservations, read back after every accepted write
  let calendar = {};
  const used = []; // ids that existed at some time, to try them again
  const count = { accepted: 0, refused: 0, booked: 0, cancelled: 0 };

  /** The month records as the client would write them: a full copy with changes. */
  const copyOf = (month) =>
    Object.fromEntries(Object.entries(calendar).filter(([night]) => night.startsWith(month)).map(([night, id]) => [night.slice(8), id]));

  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const batch = writeBatch(db);
    const months = {}; // month -> { nights, lastReservationId }
    const edit = (month, id) => {
      months[month] ??= { nights: copyOf(month) };
      months[month].lastReservationId = id;
      return months[month].nights;
    };

    if (stored.length && random.chance(0.45)) {
      const old = random.pick(stored);
      if (!random.chance(0.08)) batch.delete(at('reservations', old.id));
      nightsByMonth(old.checkIn, old.checkOut).forEach(({ month, days }) => {
        if (random.chance(0.05)) return; // forgets a month
        const nights = edit(month, old.id);
        days.forEach((day) => {
          if (!random.chance(0.02)) delete nights[day]; // or forgets a night
        });
      });
    }
    if (random.chance(0.7)) {
      const id = random.chance(0.15) && used.length ? random.pick(used) : `r${attempt}`;
      used.push(id);
      const checkIn = addDays('2027-01-20', random.below(50));
      const checkOut = addDays(checkIn, 1 + random.below(random.chance(0.2) ? 45 : 5));
      if (!random.chance(0.06)) {
        batch.set(at('reservations', id), {
          checkIn,
          checkOut,
          customerName: 'ضيف',
          customerPhone: '01000000000',
          numberOfPeople: 2,
          notes: '',
          createdBy: 'assistant-1',
          createdAt: serverTimestamp(),
        });
      }
      nightsByMonth(checkIn, checkOut).forEach(({ month, days }) => {
        if (random.chance(0.05)) return;
        const nights = edit(month, id);
        days.forEach((day) => {
          if (!random.chance(0.02)) nights[day] = random.chance(0.02) ? 'someone-else' : id;
        });
      });
      if (random.chance(0.05)) {
        // Takes a whole month that has nothing to do with the stay.
        const [{ month, days }] = random.pick(MONTHS);
        const nights = edit(month, id);
        days.forEach((day) => {
          nights[day] = id;
        });
      }
    }
    // A last mistake: a night too many, a night given away, a whole month emptied, a wrong name on it.
    if (random.chance(0.15) && Object.keys(months).length) {
      const month = random.pick(Object.keys(months));
      const day = random.pick(allDays);
      random.pick([
        () => (months[month].nights[day] = months[month].lastReservationId),
        () => delete months[month].nights[day],
        () => (months[month].nights = {}),
        () => (months[month].lastReservationId = random.pick(used.length ? used : ['x'])),
        () => (months[random.pick(MONTHS)[0].month] = { nights: {}, lastReservationId: months[month].lastReservationId }),
      ])();
    }
    Object.entries(months).forEach(([month, data]) => batch.set(at('months', month), data));

    const before = stored.map(({ id }) => id);
    const accepted = await batch.commit().then(
      () => true,
      (error) => {
        expect(error.code).toBe('permission-denied');
        return false;
      },
    );
    count[accepted ? 'accepted' : 'refused'] += 1;
    if (accepted) {
      const now = await database.bookingsOf(PUBLIC_CHALET);
      expect({ attempt, nights: now.nights }).toEqual({ attempt, nights: calendarOf(now.reservations) });
      expect({ attempt, twice: nightsBookedTwice(now.reservations) }).toEqual({ attempt, twice: [] });
      stored = now.reservations;
      calendar = now.nights;
      // By id and not by the number of reservations: one write can cancel a booking and add another.
      const after = stored.map(({ id }) => id);
      if (after.some((id) => !before.includes(id))) count.booked += 1;
      if (before.some((id) => !after.includes(id))) count.cancelled += 1;
    }
  }

  // The test means nothing when everything is refused, or when nothing is.
  console.log(`hostile client, seed ${SEED}:`, count);
  expect(count.booked).toBeGreaterThan(50);
  expect(count.cancelled).toBeGreaterThan(50);
  expect(count.refused).toBeGreaterThan(200);
  await database.stop();
});

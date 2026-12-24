import { FieldValue } from 'firebase-admin/firestore';
import { nightsByMonth } from '../../src/domain/dates.js';
import { planBookings, planChalet } from './planMigration.js';

const nightsIn = (months) =>
  Object.fromEntries(
    months.docs.flatMap((month) => Object.entries(month.data().nights).map(([day, id]) => [`${month.id}-${day}`, id])),
  );

/**
 * Moves the old bookings of every chalet to the new records. Reports only, unless `write` is true.
 * Each chalet moves completely or not at all, and a chalet that has moved is left alone the next time.
 */
export async function migrate(db, { timeZone, write = false }) {
  const chalets = await db.collection('chalets').get();
  const report = [];
  for (const { ref } of chalets.docs) {
    const plan = await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(ref);
      const booked = nightsIn(await transaction.get(ref.collection('months')));
      const chalet = snapshot.data();
      const { changes, problems, ownerContact, hasOldList } = planChalet(chalet);
      const { move, setAside } = planBookings(chalet.reservations ?? [], { timeZone, booked });
      const result = { id: ref.id, name: chalet.name, move, setAside, changes, problems, movesOwnerContact: ownerContact !== null };
      if (!write) return result;

      const months = {};
      move.forEach(({ reservation }) => {
        const newRef = ref.collection('reservations').doc();
        transaction.create(newRef, { ...reservation, createdBy: 'migration', createdAt: FieldValue.serverTimestamp() });
        nightsByMonth(reservation.checkIn, reservation.checkOut).forEach(({ month, days }) => {
          months[month] ??= { nights: {} };
          days.forEach((day) => {
            months[month].nights[day] = newRef.id;
          });
          months[month].lastReservationId = newRef.id;
        });
      });
      Object.entries(months).forEach(([month, data]) => transaction.set(ref.collection('months').doc(month), data, { merge: true }));

      if (setAside.length) {
        // Kept for a person to decide. No rule opens this record, so only the Firebase console shows it.
        transaction.set(
          ref.collection('private').doc('oldBookings'),
          { bookings: FieldValue.arrayUnion(...setAside.map(({ old, reason }) => ({ reason, booking: old }))) },
          { merge: true },
        );
      }
      if (ownerContact !== null) transaction.set(ref.collection('private').doc('owner'), { ownerContact });
      const cleaned = {
        ...changes,
        ...(ownerContact !== null && { ownerContact: FieldValue.delete() }),
        ...(hasOldList && { reservations: FieldValue.delete() }),
        ...(chalet.createdAt === undefined && { createdAt: FieldValue.serverTimestamp() }),
      };
      if (Object.keys(cleaned).length) transaction.update(ref, cleaned);
      return result;
    });
    report.push(plan);
  }
  return report;
}

/** Reads everything back and returns what does not add up. An empty list means the data is sound. */
export async function findProblems(db) {
  const problems = [];
  for (const chalet of (await db.collection('chalets').get()).docs) {
    const reservations = await chalet.ref.collection('reservations').get();
    const nights = nightsIn(await chalet.ref.collection('months').get());
    const expected = {};
    reservations.docs.forEach((reservation) => {
      const { checkIn, checkOut } = reservation.data();
      nightsByMonth(checkIn, checkOut).forEach(({ month, days }) =>
        days.forEach((day) => {
          const night = `${month}-${day}`;
          if (expected[night]) problems.push(`${chalet.id}: ${night} is booked twice`);
          expected[night] = reservation.id;
        }),
      );
    });
    new Set([...Object.keys(expected), ...Object.keys(nights)]).forEach((night) => {
      if (expected[night] !== nights[night]) problems.push(`${chalet.id}: ${night} is ${nights[night] ?? 'free'} in the calendar, but belongs to ${expected[night] ?? 'nobody'}`);
    });
    ['ownerContact', 'reservations'].forEach((field) => {
      if (field in chalet.data()) problems.push(`${chalet.id}: the public record still has ${field}`);
    });
  }
  return problems;
}

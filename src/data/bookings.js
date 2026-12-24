import {
  collection,
  deleteField,
  doc,
  getDocFromServer,
  onSnapshot,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import { checkBookingForm, findTakenNights } from '../domain/booking';
import { nightsByMonth } from '../domain/dates';
import { AppError } from './errors';

// Every chalet has one record per month: { nights: { '05': reservationId }, lastReservationId }.
// A booking writes the reservation and its nights together or not at all. firestore.rules refuses
// anything else, so these functions make a booking possible but they are not what makes it safe.

const monthRef = (db, chaletId, month) => doc(db, 'chalets', chaletId, 'months', month);
const reservationsRef = (db, chaletId) => collection(db, 'chalets', chaletId, 'reservations');

function nightsOfMonth(snapshot) {
  const nights = snapshot.exists() ? snapshot.data().nights : {};
  return Object.fromEntries(Object.entries(nights).map(([day, id]) => [`${snapshot.id}-${day}`, id]));
}

/** The nights in the months of a stay, as { '2027-01-05': reservationId }. */
async function bookedNights(read, db, chaletId, { checkIn, checkOut }) {
  const months = nightsByMonth(checkIn, checkOut);
  const snapshots = await Promise.all(months.map(({ month }) => read(monthRef(db, chaletId, month))));
  return Object.assign({}, ...snapshots.map(nightsOfMonth));
}

/** Books a stay and returns the reservation id. Throws AppError 'invalid-form', 'dates-taken' or 'offline'. */
export async function bookStay(db, uid, chaletId, form) {
  const { errors, booking } = checkBookingForm(form);
  if (!booking) throw new AppError('invalid-form', errors);

  const reservation = doc(reservationsRef(db, chaletId));
  // Throws when someone else has one of the nights. Returns true when they are already ours, which
  // happens when the booking was saved but the connection dropped before the answer came.
  const checkNights = async (read) => {
    const nights = await bookedNights(read, db, chaletId, booking);
    const taken = findTakenNights(nights, booking.checkIn, booking.checkOut);
    if (taken.length && taken.every((night) => nights[night] === reservation.id)) return true;
    if (taken.length) throw new AppError('dates-taken', taken);
    return false;
  };

  // A first look. Without a connection it fails within seconds and surely nothing was saved, while
  // the transaction below would keep trying for more than a minute.
  await checkNights(getDocFromServer).catch((error) => {
    throw error.code === 'unavailable' ? new AppError('offline') : error;
  });

  try {
    await runTransaction(
      db,
      async (transaction) => {
        if (await checkNights((ref) => transaction.get(ref))) return;

        transaction.set(reservation, { ...booking, createdBy: uid, createdAt: serverTimestamp() });
        for (const { month, days } of nightsByMonth(booking.checkIn, booking.checkOut)) {
          const nights = Object.fromEntries(days.map((day) => [day, reservation.id]));
          // merge: only these nights are sent, so another booking in the same month is never touched.
          transaction.set(monthRef(db, chaletId, month), { nights, lastReservationId: reservation.id }, { merge: true });
        }
      },
      // Two bookings for different nights of one month can meet too. The later one just tries again.
      { maxAttempts: 10 },
    );
  } catch (error) {
    // When someone else takes a night between our reading and our writing, the rules can answer
    // "permission-denied". That would be a confusing message, so look at the nights once more.
    if (error.code !== 'permission-denied') throw error;
    const saved = await checkNights(getDocFromServer).catch((reason) => {
      throw reason instanceof AppError ? reason : error;
    });
    if (!saved) throw error;
  }
  return reservation.id;
}

/** Cancels one reservation and gives its nights back. Returns false when it was already cancelled. */
export async function cancelBooking(db, chaletId, reservationId) {
  const reservation = doc(reservationsRef(db, chaletId), reservationId);
  try {
    return await runTransaction(
      db,
      async (transaction) => {
        const snapshot = await transaction.get(reservation);
        if (!snapshot.exists()) return false;

        const { checkIn, checkOut } = snapshot.data();
        transaction.delete(reservation);
        for (const { month, days } of nightsByMonth(checkIn, checkOut)) {
          const freed = Object.fromEntries(days.map((day) => [`nights.${day}`, deleteField()]));
          transaction.update(monthRef(db, chaletId, month), { ...freed, lastReservationId: reservationId });
        }
        return true;
      },
      { maxAttempts: 10 },
    );
  } catch (error) {
    // When someone else cancels it between our reading and our writing, the rules answer
    // "permission-denied", because there is nothing left to delete. Then it was already cancelled.
    if (error.code === 'permission-denied') {
      const gone = await getDocFromServer(reservation).then((snapshot) => !snapshot.exists(), () => false);
      if (gone) return false;
    }
    throw error;
  }
}

/** Calls onChange with { '2027-01-05': reservationId } now and after every change. Returns the stop function. */
export function watchBookedNights(db, chaletId, onChange, onError) {
  return onSnapshot(
    collection(db, 'chalets', chaletId, 'months'),
    (months) => onChange(Object.assign({}, ...months.docs.map(nightsOfMonth))),
    onError,
  );
}

/** Calls onChange with the reservations of a chalet, first arrival first, now and after every change. */
export function watchReservations(db, chaletId, onChange, onError) {
  return onSnapshot(
    reservationsRef(db, chaletId),
    (found) => {
      const reservations = found.docs.map((snapshot) => ({ id: snapshot.id, ...snapshot.data() }));
      onChange(reservations.sort((a, b) => (a.checkIn < b.checkIn ? -1 : 1)));
    },
    onError,
  );
}

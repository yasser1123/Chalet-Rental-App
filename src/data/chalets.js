import {
  collection,
  deleteDoc,
  doc,
  getDocsFromServer,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { checkChaletForm } from '../domain/chalet';
import { cancelBooking } from './bookings';
import { AppError } from './errors';

const chaletRef = (db, chaletId) => doc(db, 'chalets', chaletId);
// The owner's phone is not in the chalet itself, because every signed-in person can read that one.
const ownerRef = (db, chaletId) => doc(db, 'chalets', chaletId, 'private', 'owner');
// Bookings that scripts/migrateOldBookings.js could not move. They hold names and phones.
const oldBookingsRef = (db, chaletId) => doc(db, 'chalets', chaletId, 'private', 'oldBookings');

function checked(form) {
  const result = checkChaletForm(form);
  if (!result.chalet) throw new AppError('invalid-form', result.errors);
  return result;
}

export async function addChalet(db, form) {
  const { chalet, ownerContact } = checked(form);
  const ref = doc(collection(db, 'chalets'));
  const batch = writeBatch(db);
  batch.set(ref, { ...chalet, createdAt: serverTimestamp() });
  batch.set(ownerRef(db, ref.id), { ownerContact });
  await batch.commit();
  return ref.id;
}

export async function updateChalet(db, chaletId, form) {
  const { chalet, ownerContact } = checked(form);
  const batch = writeBatch(db);
  batch.update(chaletRef(db, chaletId), chalet);
  batch.set(ownerRef(db, chaletId), { ownerContact });
  await batch.commit();
}

async function cancelAllBookings(db, chaletId) {
  const reservations = await getDocsFromServer(collection(db, 'chalets', chaletId, 'reservations'));
  for (const reservation of reservations.docs) await cancelBooking(db, chaletId, reservation.id);
}

/** Deletes a chalet with everything under it. If it stops while bookings are being cancelled, it can be started again. */
export async function deleteChalet(db, chaletId) {
  await cancelAllBookings(db, chaletId);

  const batch = writeBatch(db);
  batch.delete(ownerRef(db, chaletId));
  batch.delete(oldBookingsRef(db, chaletId));
  batch.delete(chaletRef(db, chaletId));
  await batch.commit();

  // The rules refuse new bookings now that the chalet is gone. This catches one that was made
  // while the chalet was being deleted, so no customer's details are left behind.
  await cancelAllBookings(db, chaletId);
  const months = await getDocsFromServer(collection(db, 'chalets', chaletId, 'months'));
  await Promise.all(months.docs.map((month) => deleteDoc(month.ref)));
}

/** Calls onChange with the chalets this person may see, now and after every change. */
export function watchChalets(db, isAdmin, onChange, onError) {
  const chalets = collection(db, 'chalets');
  return onSnapshot(
    isAdmin ? chalets : query(chalets, where('isPublic', '==', true)),
    (found) => onChange(found.docs.map((snapshot) => ({ ...snapshot.data(), id: snapshot.id }))),
    onError,
  );
}

/** Calls onChange with one chalet, or with null when it does not exist. */
export function watchChalet(db, chaletId, onChange, onError) {
  return onSnapshot(
    chaletRef(db, chaletId),
    (snapshot) => onChange(snapshot.exists() ? { ...snapshot.data(), id: snapshot.id } : null),
    onError,
  );
}

/** Staff only: calls onChange with the owner's phone. */
export function watchOwnerContact(db, chaletId, onChange, onError) {
  return onSnapshot(
    ownerRef(db, chaletId),
    (snapshot) => onChange(snapshot.exists() ? snapshot.data().ownerContact : ''),
    onError,
  );
}

import { MAX_NIGHTS, findTakenNights } from '../../src/domain/booking.js';
import { addDays, countNights, isDateKey, listNights } from '../../src/domain/dates.js';
import { parseAmount, toWesternDigits } from '../../src/domain/text.js';

// The old app kept every booking in a list inside the public chalet record, with dates like
// '2027-01-14T22:30:00.000Z'. That moment is already the 15th in Egypt, and the 15th is the day the
// person saw and picked, so the day is read in the time zone the app was used in.
export function dayInTimeZone(isoText, timeZone) {
  const time = new Date(isoText);
  if (typeof isoText !== 'string' || Number.isNaN(time.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(time);
  const part = (type) => parts.find((found) => found.type === type).value;
  const day = `${part('year')}-${part('month')}-${part('day')}`;
  return isDateKey(day) ? day : null;
}

/**
 * Decides what happens to each old booking of one chalet, without writing anything.
 * `booked` holds the nights that are already in the new calendar.
 *
 * Bookings are taken in the order they were made. When two overlap, the first keeps its nights and
 * the other is set aside for a person: a script cannot know who was promised the chalet.
 */
export function planBookings(oldBookings, { timeZone, booked = {} }) {
  const nightsTaken = { ...booked };
  const move = [];
  const setAside = [];

  oldBookings.forEach((old, index) => {
    const checkIn = dayInTimeZone(old?.rentStartDate, timeZone);
    const lastDay = dayInTimeZone(old?.rentEndDate, timeZone);
    const refuse = (reason, details = {}) => setAside.push({ index, old, checkIn, checkOut: lastDay, reason, ...details });

    if (!checkIn || !lastDay) return refuse('no-valid-dates');
    if (lastDay < checkIn) return refuse('end-before-start');
    // The old calendar blocked the day when start and end were the same, so it stays one night.
    const sameDay = lastDay === checkIn;
    const checkOut = sameDay ? addDays(checkIn, 1) : lastDay;
    if (countNights(checkIn, checkOut) > MAX_NIGHTS) return refuse('too-many-nights');

    const taken = findTakenNights(nightsTaken, checkIn, checkOut);
    if (taken.length) return refuse('overlap', { nights: taken, with: [...new Set(taken.map((night) => nightsTaken[night]))] });

    listNights(checkIn, checkOut).forEach((night) => {
      nightsTaken[night] = index;
    });
    const people = toWesternDigits(String(old.numberOfPeople ?? '').trim());
    return move.push({
      index,
      sameDay,
      reservation: {
        checkIn,
        checkOut,
        customerName: String(old.customerName ?? ''),
        customerPhone: String(old.customerPhone ?? ''),
        numberOfPeople: /^\d+$/.test(people) ? Number(people) : people,
        notes: String(old.notes ?? ''),
      },
    });
  });

  // The old calendar coloured the end date too. Now it is the checkout day, so it can be booked.
  move.forEach((booking) => {
    const { checkOut } = booking.reservation;
    booking.freedDay = booking.sameDay || checkOut in nightsTaken ? null : checkOut;
  });
  return { move, setAside };
}

const KNOWN_FIELDS = ['name', 'description', 'price', 'resort', 'isPublic', 'createdAt', 'ownerContact', 'reservations'];

/** What has to change in the chalet record itself, so that the new rules accept later edits. */
export function planChalet(chalet) {
  const changes = {};
  if (typeof chalet.price !== 'number') {
    const price = parseAmount(chalet.price);
    if (price !== null) changes.price = price;
  }
  ['description', 'resort'].forEach((field) => {
    if (typeof chalet[field] !== 'string') changes[field] = '';
  });
  if (typeof chalet.isPublic !== 'boolean') changes.isPublic = false;

  const problems = [];
  if (typeof chalet.price !== 'number' && changes.price === undefined) problems.push(`the price "${chalet.price}" is not a number`);
  if (typeof chalet.name !== 'string' || !chalet.name.trim()) problems.push('it has no name');
  const unknown = Object.keys(chalet).filter((field) => !KNOWN_FIELDS.includes(field));
  if (unknown.length) problems.push(`fields the new app does not know: ${unknown.join(', ')}`);

  return {
    changes,
    problems,
    ownerContact: 'ownerContact' in chalet ? String(chalet.ownerContact ?? '') : null,
    hasOldList: 'reservations' in chalet,
  };
}

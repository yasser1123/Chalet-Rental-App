import { countNights, isDateKey, listNights } from './dates.js';
import { cleanPhone, cleanText, toWesternDigits } from './text.js';

// 60 nights never touch more than three calendar months. The security rules look at one record
// per month, so this limit keeps them well under Firestore's limit on lookups.
export const MAX_NIGHTS = 60;

/**
 * Checks what a person typed. Returns { errors, booking }: `errors` has a code for each field that
 * is wrong, and `booking` is the clean record, or null when something is wrong.
 * firestore.rules repeats these checks, because a check in the app alone can be skipped.
 */
export function checkBookingForm(form) {
  const errors = {};
  const { checkIn, checkOut } = form;
  const customerName = cleanText(form.customerName);
  const customerPhone = cleanPhone(form.customerPhone);
  const people = toWesternDigits(cleanText(form.numberOfPeople));
  const notes = cleanText(form.notes);

  if (!isDateKey(checkIn)) errors.checkIn = 'not-a-date';
  if (!isDateKey(checkOut)) errors.checkOut = 'not-a-date';
  if (!errors.checkIn && !errors.checkOut) {
    const nights = countNights(checkIn, checkOut);
    if (nights < 1) errors.checkOut = 'not-after-check-in';
    else if (nights > MAX_NIGHTS) errors.checkOut = 'too-many-nights';
  }

  if (!customerName) errors.customerName = 'missing';
  else if (customerName.length > 100) errors.customerName = 'too-long';

  if (!customerPhone) errors.customerPhone = 'missing';
  else if (!/^\+?\d{7,15}$/.test(customerPhone)) errors.customerPhone = 'not-a-phone';

  if (!people) errors.numberOfPeople = 'missing';
  else if (!/^\d{1,3}$/.test(people) || Number(people) < 1 || Number(people) > 100) errors.numberOfPeople = 'not-a-number';

  if (notes.length > 1000) errors.notes = 'too-long';

  const booking = Object.keys(errors).length
    ? null
    : { checkIn, checkOut, customerName, customerPhone, numberOfPeople: Number(people), notes };
  return { errors, booking };
}

/** Which nights of a stay are already in `booked`, a map of '2027-01-05' to a reservation id. */
export function findTakenNights(booked, checkIn, checkOut) {
  return listNights(checkIn, checkOut).filter((night) => night in booked);
}

// A date is plain text like '2027-01-31'. A night is named after the day it starts on,
// so a stay from the 5th to the 8th uses the nights 5, 6 and 7 and the 8th stays free.
//
// The arithmetic is done in UTC, where every day has 24 hours. That way neither the phone's
// time zone nor the two clock changes a year in Egypt can move a date.

const DAY_MS = 24 * 60 * 60 * 1000;

function toUtcMs(key) {
  const [year, month, day] = key.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

function fromUtcMs(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

/** True only for a real calendar day written as YYYY-MM-DD. */
export function isDateKey(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && fromUtcMs(toUtcMs(value)) === value;
}

/** The calendar day that a JavaScript Date shows on this phone. */
export function dateKeyOf(date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** A Date for a date picker. It is noon, because midnight does not exist on the day the clocks go forward. */
export function dateOf(key) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

export function addDays(key, days) {
  return fromUtcMs(toUtcMs(key) + days * DAY_MS);
}

export function countNights(checkIn, checkOut) {
  return (toUtcMs(checkOut) - toUtcMs(checkIn)) / DAY_MS;
}

export function listNights(checkIn, checkOut) {
  const nights = [];
  for (let night = checkIn; night < checkOut; night = addDays(night, 1)) nights.push(night);
  return nights;
}

/** The nights of a stay, grouped the way the database keeps them: [{ month: '2027-01', days: ['30', '31'] }]. */
export function nightsByMonth(checkIn, checkOut) {
  const months = [];
  let current = null;
  for (const night of listNights(checkIn, checkOut)) {
    const month = night.slice(0, 7);
    if (!current || current.month !== month) {
      current = { month, days: [] };
      months.push(current);
    }
    current.days.push(night.slice(8));
  }
  return months;
}

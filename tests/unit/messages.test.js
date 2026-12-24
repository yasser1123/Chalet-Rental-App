import { checkBookingForm } from '../../src/domain/booking';
import { checkChaletForm } from '../../src/domain/chalet';
import { AppError } from '../../src/data/errors';
import { describeNights, errorMessage, fieldMessage } from '../../src/messages';

const UNKNOWN = 'حدث خطأ. حاول مرة أخرى.';
const long = 'a'.repeat(6000);

test('every problem a form can report has its own Arabic sentence', () => {
  const booking = { checkIn: '2027-01-05', checkOut: '2027-01-06' };
  const allErrors = [
    checkBookingForm({}),
    checkBookingForm({ ...booking, checkOut: '2027-01-01', customerName: long, customerPhone: 'x', numberOfPeople: 'x', notes: long }),
    checkBookingForm({ ...booking, checkOut: '2028-01-01' }),
    checkChaletForm({}),
    checkChaletForm({ name: long, description: long, price: 'x', resort: long, ownerContact: long }),
  ].flatMap(({ errors }) => Object.entries(errors));

  expect(allErrors.length).toBeGreaterThan(15);
  allErrors.forEach(([field, code]) => {
    expect({ field, code, message: fieldMessage(field, code) }).not.toEqual({ field, code, message: UNKNOWN });
    expect(fieldMessage(field, code)).toMatch(/[\u0600-\u06ff]/);
  });
});

test('a field without a problem has no message', () => {
  expect(fieldMessage('customerName', undefined)).toBe('');
});

test('taken dates are named in the message', () => {
  const message = errorMessage(new AppError('dates-taken', ['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-10']));
  expect(message).toContain('محجوزة');
  expect(message).toContain('من ليلة 2027-01-05 إلى ليلة 2027-01-07، ليلة 2027-01-10');
});

test('nights over the end of a month read as one run', () => {
  expect(describeNights(['2027-01-31', '2027-02-01'])).toBe('من ليلة 2027-01-31 إلى ليلة 2027-02-01');
});

test.each(['permission-denied', 'unavailable', 'auth/invalid-credential', 'auth/email-already-in-use', 'auth/weak-password', 'auth/network-request-failed'])(
  '%s has its own sentence',
  (code) => {
    expect(errorMessage({ code })).not.toBe(UNKNOWN);
  },
);

test('anything else still says something', () => {
  expect(errorMessage(new Error('boom'))).toBe(UNKNOWN);
});

import { MAX_NIGHTS, checkBookingForm, findTakenNights } from '../../src/domain/booking';

const form = (changes = {}) => ({
  checkIn: '2027-01-05',
  checkOut: '2027-01-08',
  customerName: 'ضيف تجريبي',
  customerPhone: '01000000000',
  numberOfPeople: '4',
  notes: '',
  ...changes,
});

const errorsOf = (changes) => checkBookingForm(form(changes)).errors;

test('a complete form gives a clean booking and no errors', () => {
  const { errors, booking } = checkBookingForm(
    form({ customerName: '  ضيف تجريبي ', customerPhone: '0100 000-0000', numberOfPeople: ' 4 ', notes: ' هدوء ' }),
  );
  expect(errors).toEqual({});
  expect(booking).toEqual({
    checkIn: '2027-01-05',
    checkOut: '2027-01-08',
    customerName: 'ضيف تجريبي',
    customerPhone: '01000000000',
    numberOfPeople: 4,
    notes: 'هدوء',
  });
});

describe('dates', () => {
  test('an end before the start is refused', () => {
    expect(errorsOf({ checkOut: '2027-01-01' })).toEqual({ checkOut: 'not-after-check-in' });
  });

  test('an end on the start day is refused, because it has no night', () => {
    expect(errorsOf({ checkOut: '2027-01-05' })).toEqual({ checkOut: 'not-after-check-in' });
  });

  test('one night is enough', () => {
    expect(errorsOf({ checkOut: '2027-01-06' })).toEqual({});
  });

  test('the longest stay is accepted and one more night is refused', () => {
    expect(MAX_NIGHTS).toBe(60);
    expect(errorsOf({ checkIn: '2027-01-31', checkOut: '2027-04-01' })).toEqual({});
    expect(errorsOf({ checkIn: '2027-01-31', checkOut: '2027-04-02' })).toEqual({ checkOut: 'too-many-nights' });
  });

  test('text that is not a date is refused', () => {
    expect(errorsOf({ checkIn: '2027-02-30' })).toEqual({ checkIn: 'not-a-date' });
    expect(errorsOf({ checkOut: '' })).toEqual({ checkOut: 'not-a-date' });
    expect(errorsOf({ checkIn: undefined, checkOut: undefined })).toEqual({
      checkIn: 'not-a-date',
      checkOut: 'not-a-date',
    });
  });
});

describe('customer', () => {
  test.each(['', '   ', undefined, null])('a name of %p is missing', (customerName) => {
    expect(errorsOf({ customerName })).toEqual({ customerName: 'missing' });
  });

  test('a very long name is refused', () => {
    expect(errorsOf({ customerName: 'a'.repeat(100) })).toEqual({});
    expect(errorsOf({ customerName: 'a'.repeat(101) })).toEqual({ customerName: 'too-long' });
  });

  test.each(['', '  ', undefined])('a phone of %p is missing', (customerPhone) => {
    expect(errorsOf({ customerPhone })).toEqual({ customerPhone: 'missing' });
  });

  test.each(['abc', '12345', '0100000000000000', '0100+000000', '++20100000000'])(
    '%s is not a phone number',
    (customerPhone) => {
      expect(errorsOf({ customerPhone })).toEqual({ customerPhone: 'not-a-phone' });
    },
  );

  test.each([
    ['٠١٠٠٠٠٠٠٠٠٠', '01000000000'], // Arabic digits from an Arabic keyboard
    ['۰۱۰۰۰۰۰۰۰۰۰', '01000000000'], // Persian digits
    ['+20 100 000 0000', '+201000000000'],
    ['\u202a+20 100 000 0000\u202c', '+201000000000'], // copied from a chat app, with invisible marks
    ['(02) 0000-0000', '0200000000'],
  ])('the phone %p is saved as %s', (customerPhone, saved) => {
    expect(checkBookingForm(form({ customerPhone }))).toMatchObject({ errors: {}, booking: { customerPhone: saved } });
  });

  test.each(['', ' ', undefined])('a number of people of %p is missing', (numberOfPeople) => {
    expect(errorsOf({ numberOfPeople })).toEqual({ numberOfPeople: 'missing' });
  });

  test.each(['0', '-1', '2.5', 'four', '101', '1e2'])('%s people is refused', (numberOfPeople) => {
    expect(errorsOf({ numberOfPeople })).toEqual({ numberOfPeople: 'not-a-number' });
  });

  test('Arabic digits work for the number of people', () => {
    expect(checkBookingForm(form({ numberOfPeople: '١٢' })).booking.numberOfPeople).toBe(12);
  });

  test('notes may be empty but not endless', () => {
    expect(checkBookingForm(form({ notes: undefined }))).toMatchObject({ errors: {}, booking: { notes: '' } });
    expect(errorsOf({ notes: 'a'.repeat(1001) })).toEqual({ notes: 'too-long' });
  });
});

test('every problem is reported at once, so nobody fixes the form one error at a time', () => {
  const { errors, booking } = checkBookingForm({});
  expect(Object.keys(errors).sort()).toEqual(['checkIn', 'checkOut', 'customerName', 'customerPhone', 'numberOfPeople']);
  expect(booking).toBeNull();
});

describe('findTakenNights', () => {
  const booked = { '2027-01-05': 'reservation-a', '2027-01-06': 'reservation-a' };

  test.each([
    ['the same stay', '2027-01-05', '2027-01-07', ['2027-01-05', '2027-01-06']],
    ['a stay that covers it', '2027-01-01', '2027-01-20', ['2027-01-05', '2027-01-06']],
    ['a stay inside it', '2027-01-06', '2027-01-07', ['2027-01-06']],
    ['a stay that ends on its second night', '2027-01-04', '2027-01-06', ['2027-01-05']],
    ['a stay that starts on its second night', '2027-01-06', '2027-01-10', ['2027-01-06']],
    ['arriving on its checkout day', '2027-01-07', '2027-01-10', []],
    ['leaving on its first day', '2027-01-01', '2027-01-05', []],
  ])('%s', (_, checkIn, checkOut, taken) => {
    expect(findTakenNights(booked, checkIn, checkOut)).toEqual(taken);
  });
});

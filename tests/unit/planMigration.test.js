import { dayInTimeZone, planBookings, planChalet } from '../../scripts/lib/planMigration';

const old = (rentStartDate, rentEndDate, changes = {}) => ({
  rentStartDate,
  rentEndDate,
  customerName: 'ضيف تجريبي',
  customerPhone: '01000000000',
  numberOfPeople: '4',
  notes: '',
  ...changes,
});
const day = (date) => `${date}T10:00:00.000Z`;
const plan = (bookings, booked) => planBookings(bookings, { timeZone: 'Africa/Cairo', booked });
const stays = ({ move }) => move.map(({ reservation }) => [reservation.checkIn, reservation.checkOut]);

describe('the day the person picked', () => {
  test.each([
    ['2027-01-14T22:30:00.000Z', '2027-01-15'], // half past midnight in winter, two hours ahead
    ['2027-01-14T21:59:59.000Z', '2027-01-14'],
    ['2027-07-14T21:00:00.000Z', '2027-07-15'], // midnight in summer, three hours ahead
    ['2027-07-14T20:59:59.000Z', '2027-07-14'],
    ['2027-12-31T22:00:00.000Z', '2028-01-01'],
  ])('%s is %s in Egypt', (text, expected) => {
    expect(dayInTimeZone(text, 'Africa/Cairo')).toBe(expected);
  });

  test.each([undefined, null, '', 'soon', 5])('%p is not a date', (text) => {
    expect(dayInTimeZone(text, 'Africa/Cairo')).toBeNull();
  });
});

test('a sound booking moves, with the end date as the checkout day', () => {
  const { move, setAside } = plan([old(day('2027-07-01'), day('2027-07-08'), { numberOfPeople: '٤', notes: 'هدوء' })]);
  expect(setAside).toEqual([]);
  expect(move).toEqual([
    {
      index: 0,
      sameDay: false,
      freedDay: '2027-07-08', // coloured in the old calendar, free in the new one
      reservation: {
        checkIn: '2027-07-01',
        checkOut: '2027-07-08',
        customerName: 'ضيف تجريبي',
        customerPhone: '01000000000',
        numberOfPeople: 4,
        notes: 'هدوء',
      },
    },
  ]);
});

test('a guest may arrive on the day another one leaves', () => {
  const result = plan([old(day('2027-07-01'), day('2027-07-05')), old(day('2027-07-05'), day('2027-07-08'))]);
  expect(result.setAside).toEqual([]);
  expect(result.move).toHaveLength(2);
  // The 5th is not free after all: the next guest has it.
  expect(result.move.map(({ freedDay }) => freedDay)).toEqual([null, '2027-07-08']);
});

test('of two bookings that overlap the first keeps its nights and the other is set aside with the reason', () => {
  const result = plan([
    old(day('2027-07-01'), day('2027-07-05')),
    old(day('2027-07-03'), day('2027-07-08')),
    old(day('2027-07-06'), day('2027-07-09')),
  ]);
  expect(stays(result)).toEqual([
    ['2027-07-01', '2027-07-05'],
    ['2027-07-06', '2027-07-09'], // it only overlapped the one that was set aside
  ]);
  expect(result.setAside).toMatchObject([{ index: 1, reason: 'overlap', nights: ['2027-07-03', '2027-07-04'], with: [0] }]);
});

test('nights that are already in the new calendar are respected', () => {
  const result = plan([old(day('2027-07-01'), day('2027-07-05'))], { '2027-07-04': 'new-reservation' });
  expect(result.move).toEqual([]);
  expect(result.setAside).toMatchObject([{ reason: 'overlap', nights: ['2027-07-04'], with: ['new-reservation'] }]);
});

test('the same start and end day stays one night, because the old calendar blocked that day', () => {
  const result = plan([old(day('2027-07-01'), day('2027-07-01'))]);
  expect(stays(result)).toEqual([['2027-07-01', '2027-07-02']]);
  expect(result.move[0].sameDay).toBe(true);
});

test.each([
  ['end-before-start', old(day('2027-07-05'), day('2027-07-01'))],
  ['no-valid-dates', old('soon', day('2027-07-01'))],
  ['no-valid-dates', old(day('2027-07-01'), undefined)],
  ['no-valid-dates', null],
  ['too-many-nights', old(day('2027-07-01'), day('2027-08-31'))],
])('a booking that cannot be right is set aside: %s', (reason, booking) => {
  const result = plan([booking]);
  expect(result.move).toEqual([]);
  expect(result.setAside).toMatchObject([{ index: 0, reason, old: booking }]);
});

test('a booking without a name still blocks its nights', () => {
  const result = plan([old(day('2027-07-01'), day('2027-07-03'), { customerName: '', numberOfPeople: 'two' })]);
  expect(result.move[0].reservation).toMatchObject({ customerName: '', numberOfPeople: 'two' });
});

describe('the chalet record', () => {
  const chalet = { name: 'شاليه', description: '', price: '1500', resort: '', isPublic: true, ownerContact: '0100', reservations: [] };

  test('a price as text becomes a number', () => {
    expect(planChalet(chalet)).toEqual({ changes: { price: 1500 }, problems: [], ownerContact: '0100', hasOldList: true });
  });

  test('a price that is not a number is reported and not guessed', () => {
    const { changes, problems } = planChalet({ ...chalet, price: 'ask' });
    expect(changes).toEqual({});
    expect(problems).toEqual(['the price "ask" is not a number']);
  });

  test('missing and unknown fields', () => {
    expect(planChalet({ name: 'شاليه', price: 1, photo: 'x' })).toEqual({
      changes: { description: '', resort: '', isPublic: false },
      problems: ['fields the new app does not know: photo'],
      ownerContact: null,
      hasOldList: false,
    });
  });

  test('a chalet that already moved needs nothing', () => {
    expect(planChalet({ name: 'شاليه', description: '', price: 1, resort: '', isPublic: true, createdAt: 1 })).toEqual({
      changes: {},
      problems: [],
      ownerContact: null,
      hasOldList: false,
    });
  });
});

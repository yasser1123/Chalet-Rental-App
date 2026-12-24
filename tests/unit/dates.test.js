import {
  addDays,
  countNights,
  dateKeyOf,
  dateOf,
  isDateKey,
  listNights,
  nightsByMonth,
} from '../../src/domain/dates';

describe('isDateKey', () => {
  test.each(['2027-01-01', '2028-02-29', '2027-12-31'])('accepts %s', (key) => {
    expect(isDateKey(key)).toBe(true);
  });

  test.each([
    '2027-02-29', // not a leap year
    '2027-04-31',
    '2027-13-01',
    '2027-00-10',
    '2027-01-00',
    '2027-1-1',
    '01-01-2027',
    '2027-01-01T00:00:00.000Z',
    '٢٠٢٧-٠١-٠١',
    ' 2027-01-01',
    '',
    null,
    undefined,
    20270101,
    new Date(),
  ])('refuses %p', (key) => {
    expect(isDateKey(key)).toBe(false);
  });
});

describe('the day a person picks is the day that is saved', () => {
  // The tests run with TZ=Africa/Cairo, see tests/setTimeZone.js.
  test('the tests really run in Egyptian time', () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Africa/Cairo');
  });

  test('midnight in Egypt stays on the same day', () => {
    const picked = new Date(2027, 0, 15, 0, 0, 0);
    // This is what the app saved before, and it is the day before.
    expect(picked.toISOString().split('T')[0]).toBe('2027-01-14');
    expect(dateKeyOf(picked)).toBe('2027-01-15');
  });

  test.each([0, 1, 2, 12, 21, 22, 23])('hour %i of the day gives the same day', (hour) => {
    expect(dateKeyOf(new Date(2027, 6, 1, hour, 30))).toBe('2027-07-01');
    expect(dateKeyOf(new Date(2027, 0, 1, hour, 30))).toBe('2027-01-01');
  });

  test('every day of two years survives the trip to a Date and back', () => {
    // Two years include both clock changes in Egypt and a leap day.
    let key = '2027-01-01';
    for (let i = 0; i < 731; i += 1) {
      expect(dateKeyOf(dateOf(key))).toBe(key);
      key = addDays(key, 1);
    }
    expect(key).toBe('2029-01-01');
  });

  test('a one digit month and day get their zero', () => {
    expect(dateKeyOf(new Date(2027, 2, 5, 12))).toBe('2027-03-05');
  });
});

describe('addDays', () => {
  test.each([
    ['2027-01-31', 1, '2027-02-01'],
    ['2027-12-31', 1, '2028-01-01'],
    ['2028-02-28', 1, '2028-02-29'],
    ['2027-02-28', 1, '2027-03-01'],
    ['2027-03-01', -1, '2027-02-28'],
    ['2027-04-29', 2, '2027-05-01'], // the clocks go forward in Egypt on 30 April 2027
    ['2027-10-28', 2, '2027-10-30'], // and back at the end of 28 October 2027
    ['2027-05-10', 0, '2027-05-10'],
  ])('%s plus %i is %s', (key, days, expected) => {
    expect(addDays(key, days)).toBe(expected);
  });
});

describe('countNights', () => {
  test('the checkout day is not a night', () => {
    expect(countNights('2027-01-01', '2027-01-08')).toBe(7);
    expect(countNights('2027-01-01', '2027-01-02')).toBe(1);
  });

  test('the same day is zero nights and a backwards stay is negative', () => {
    expect(countNights('2027-01-01', '2027-01-01')).toBe(0);
    expect(countNights('2027-01-08', '2027-01-01')).toBe(-7);
  });

  test('a clock change does not add or remove a night', () => {
    expect(countNights('2027-04-28', '2027-05-02')).toBe(4);
    expect(countNights('2027-10-27', '2027-10-31')).toBe(4);
  });
});

describe('listNights', () => {
  test('lists every night and leaves the checkout day out', () => {
    expect(listNights('2027-01-30', '2027-02-02')).toEqual(['2027-01-30', '2027-01-31', '2027-02-01']);
  });

  test('two stays that meet on one day share no night', () => {
    const first = listNights('2027-01-01', '2027-01-05');
    const second = listNights('2027-01-05', '2027-01-09');
    expect(first.filter((night) => second.includes(night))).toEqual([]);
  });

  test('gives nothing for a stay without nights', () => {
    expect(listNights('2027-01-05', '2027-01-05')).toEqual([]);
    expect(listNights('2027-01-05', '2027-01-01')).toEqual([]);
  });
});

describe('nightsByMonth', () => {
  test('one month', () => {
    expect(nightsByMonth('2027-01-05', '2027-01-08')).toEqual([{ month: '2027-01', days: ['05', '06', '07'] }]);
  });

  test('a stay over the end of the year', () => {
    expect(nightsByMonth('2027-12-30', '2028-01-02')).toEqual([
      { month: '2027-12', days: ['30', '31'] },
      { month: '2028-01', days: ['01'] },
    ]);
  });

  test('checking out on the first of a month does not touch that month', () => {
    expect(nightsByMonth('2027-01-30', '2027-02-01')).toEqual([{ month: '2027-01', days: ['30', '31'] }]);
  });

  test('no stay of 60 nights or less touches more than three months, whatever day it starts', () => {
    let start = '2027-01-01';
    let most = 0;
    for (let i = 0; i < 4 * 366; i += 1) {
      most = Math.max(most, nightsByMonth(start, addDays(start, 60)).length);
      start = addDays(start, 1);
    }
    expect(most).toBe(3);
    // 61 nights can: 31 January, all of February and March, and 1 April.
    expect(nightsByMonth('2027-01-31', addDays('2027-01-31', 61))).toHaveLength(4);
  });
});

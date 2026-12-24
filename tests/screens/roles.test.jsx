import { act, render, screen } from '@testing-library/react-native';
import ChaletDetailScreen from '../../app/chalet/[id]';
import ChaletList from '../../app/chaletList';
import { watchBookedNights } from '../../src/data/bookings';
import { watchChalet, watchChalets, watchOwnerContact } from '../../src/data/chalets';
import { useSession } from '../../src/session';
import { people } from './support';

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: 'nawras' }),
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock('../../src/firebase', () => ({ db: 'db' }));
jest.mock('../../src/session', () => ({ useSession: jest.fn() }));
jest.mock('../../src/data/bookings', () => ({ watchBookedNights: jest.fn() }));
jest.mock('../../src/data/chalets', () => ({ watchChalet: jest.fn(), watchChalets: jest.fn(), watchOwnerContact: jest.fn() }));

const chalet = { id: 'nawras', name: 'شاليه النورس', description: '', price: 1500, resort: '', isPublic: true };
const answer = (value, position) => (...args) => {
  args[position](value);
  return () => {};
};

beforeEach(() => {
  jest.clearAllMocks();
  watchChalet.mockImplementation(answer(chalet, 2));
  watchBookedNights.mockImplementation(answer({ '2027-07-01': 'r1' }, 2));
  watchOwnerContact.mockImplementation(answer('01000000000', 2));
  watchChalets.mockImplementation(answer([chalet], 2));
});

const see = async (person, Screen) => {
  useSession.mockReturnValue(people[person]);
  await act(async () => render(<Screen />));
  return (name) => Boolean(screen.queryByRole('button', { name }));
};

test.each([
  // person, booking buttons, edit and delete, owner's phone
  ['customer', false, false, false],
  ['assistant', true, false, true],
  ['admin', true, true, true],
])('%s sees the right buttons on the chalet page', async (person, books, manages, seesPhone) => {
  const hasButton = await see(person, ChaletDetailScreen);
  expect(screen.getByDisplayValue('شاليه النورس')).toBeTruthy();
  expect(hasButton('تقديم حجز')).toBe(books);
  expect(hasButton('عرض الحجوزات')).toBe(books);
  expect(hasButton('تعديل')).toBe(manages);
  expect(hasButton('حذف الشاليه')).toBe(manages);
  expect(Boolean(screen.queryByDisplayValue('01000000000'))).toBe(seesPhone);
  // A customer's app does not even ask for the phone: the database would refuse.
  expect(watchOwnerContact).toHaveBeenCalledTimes(seesPhone ? 1 : 0);
});

test.each([
  ['customer', false],
  ['assistant', false],
  ['admin', true],
])('%s asks for the right chalets', async (person, isAdmin) => {
  const hasButton = await see(person, ChaletList);
  expect(watchChalets).toHaveBeenCalledWith('db', isAdmin, expect.any(Function), expect.any(Function));
  expect(hasButton('إضافة شاليه')).toBe(isAdmin);
});

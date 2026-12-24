import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { runTransaction } from 'firebase/firestore';
import SubmitReservationScreen from '../../app/submitReservationScreen';
import { AppError } from '../../src/data/errors';
import { useSession } from '../../src/session';
import { people } from './support';

const mockRouter = { back: jest.fn(), canGoBack: () => true };

jest.mock('firebase/firestore', () => ({
  collection: jest.fn(),
  doc: jest.fn(() => ({ id: 'new-reservation' })),
  getDocFromServer: jest.fn(async () => ({ exists: () => false })),
  runTransaction: jest.fn(),
  serverTimestamp: jest.fn(),
}));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ chaletId: 'nawras' }),
  useRouter: () => mockRouter,
}));
jest.mock('../../src/firebase', () => ({ db: 'db' }));
jest.mock('../../src/session', () => ({ useSession: jest.fn() }));

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  useSession.mockReturnValue(people.assistant);
  render(<SubmitReservationScreen />);
});

const type = (label, text) => fireEvent.changeText(screen.getByLabelText(label), text);
const submit = () => fireEvent.press(screen.getByRole('button', { name: 'تقديم الحجز' }));
const fillIn = () => {
  type('اسم العميل', 'ضيف تجريبي');
  type('رقم هاتف العميل', '٠١٠٠٠٠٠٠٠٠٠');
  type('عدد الأشخاص', '٤');
};

test('an empty form names everything that is missing and does not touch the database', async () => {
  submit();
  expect(await screen.findByText('اكتب اسم العميل.')).toBeTruthy();
  expect(screen.getByText('اكتب رقم هاتف العميل.')).toBeTruthy();
  expect(screen.getByText('اكتب عدد الأشخاص.')).toBeTruthy();
  expect(runTransaction).not.toHaveBeenCalled();
});

test('taken dates are named on the screen and the form stays open', async () => {
  runTransaction.mockRejectedValue(new AppError('dates-taken', ['2027-07-01', '2027-07-02']));
  fillIn();
  submit();
  expect(await screen.findByText(/محجوزة بالفعل: من ليلة 2027-07-01 إلى ليلة 2027-07-02/)).toBeTruthy();
  expect(mockRouter.back).not.toHaveBeenCalled();
});

test('while the booking is being saved the button cannot be pressed again', async () => {
  let finish;
  runTransaction.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  fillIn();
  const button = screen.getByRole('button', { name: 'تقديم الحجز' });
  fireEvent.press(button);
  fireEvent.press(button);
  fireEvent.press(button);
  expect(await screen.findByText('جاري الحفظ...')).toBeTruthy();
  finish();
  await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
  expect(runTransaction).toHaveBeenCalledTimes(1);
  expect(Alert.alert).toHaveBeenCalledWith('نجاح', 'تم تقديم الحجز بنجاح!');
});

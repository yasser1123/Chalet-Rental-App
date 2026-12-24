import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword } from 'firebase/auth';
import SignInScreen from '../../app/index';
import { createProfile } from '../../src/data/users';
import { useSession } from '../../src/session';
import { people } from './support';

jest.mock('firebase/auth', () => ({
  createUserWithEmailAndPassword: jest.fn(),
  signInWithEmailAndPassword: jest.fn(),
  signOut: jest.fn(),
}));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('../../src/firebase', () => ({ auth: 'auth', db: 'db' }));
jest.mock('../../src/session', () => ({ useSession: jest.fn() }));
jest.mock('../../src/data/users', () => ({ createProfile: jest.fn() }));

beforeEach(() => {
  jest.clearAllMocks();
  useSession.mockReturnValue(people.signedOut);
});

const type = (label, text) => fireEvent.changeText(screen.getByLabelText(label), text);
const press = (name) => fireEvent.press(screen.getByRole('button', { name }));

test('a wrong password is explained on the screen, in Arabic', async () => {
  signInWithEmailAndPassword.mockRejectedValue({ code: 'auth/invalid-credential' });
  render(<SignInScreen />);
  type('البريد الإلكتروني', ' someone@example.com ');
  type('كلمة المرور', 'wrong');
  press('تسجيل الدخول');

  expect(await screen.findByText('البريد الإلكتروني أو كلمة المرور غير صحيحة.')).toBeTruthy();
  expect(signInWithEmailAndPassword).toHaveBeenCalledWith('auth', 'someone@example.com', 'wrong');
});

test('the message goes away when the next try works', async () => {
  signInWithEmailAndPassword.mockRejectedValueOnce({ code: 'auth/network-request-failed' }).mockResolvedValueOnce({});
  render(<SignInScreen />);
  press('تسجيل الدخول');
  expect(await screen.findByText('لا يوجد اتصال بالإنترنت.')).toBeTruthy();
  press('تسجيل الدخول');
  await waitFor(() => expect(screen.queryByText('لا يوجد اتصال بالإنترنت.')).toBeNull());
});

test('a new account needs a name before anything is created', async () => {
  render(<SignInScreen />);
  press('هل تحتاج إلى حساب؟ إنشاء حساب');
  type('البريد الإلكتروني', 'new@example.com');
  type('كلمة المرور', 'secret-1');
  press('إنشاء حساب');
  expect(await screen.findByText('اكتب اسم المستخدم.')).toBeTruthy();
  expect(createUserWithEmailAndPassword).not.toHaveBeenCalled();
});

test('a name that the database would refuse is stopped before the account is created', async () => {
  render(<SignInScreen />);
  press('هل تحتاج إلى حساب؟ إنشاء حساب');
  type('اسم المستخدم', 'a'.repeat(101));
  press('إنشاء حساب');
  expect(await screen.findByText('اسم المستخدم طويل جدًا.')).toBeTruthy();
  expect(createUserWithEmailAndPassword).not.toHaveBeenCalled();
});

test('a new account gets a profile with its name', async () => {
  const user = { uid: 'new', email: 'new@example.com' };
  createUserWithEmailAndPassword.mockResolvedValue({ user });
  render(<SignInScreen />);
  press('هل تحتاج إلى حساب؟ إنشاء حساب');
  type('اسم المستخدم', 'موظف جديد');
  type('البريد الإلكتروني', 'new@example.com');
  type('كلمة المرور', 'secret-1');
  press('إنشاء حساب');
  await waitFor(() => expect(createProfile).toHaveBeenCalledWith('db', user, 'موظف جديد'));
});

test('someone who is signed in is greeted by name', () => {
  useSession.mockReturnValue(people.customer);
  render(<SignInScreen />);
  expect(screen.getByText(/عميل/)).toBeTruthy();
  expect(screen.getByText('customer@example.com')).toBeTruthy();
});

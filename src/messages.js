import { MAX_NIGHTS } from './domain/booking';
import { addDays } from './domain/dates';

// What the app says when something is wrong. The codes come from src/domain, src/data and Firebase.

const FIELDS = {
  checkIn: { 'not-a-date': 'اختر تاريخ بداية الإيجار.' },
  checkOut: {
    'not-a-date': 'اختر تاريخ نهاية الإيجار.',
    'not-after-check-in': 'تاريخ النهاية يجب أن يكون بعد تاريخ البداية.',
    'too-many-nights': `الحد الأقصى للحجز الواحد هو ${MAX_NIGHTS} ليلة.`,
  },
  customerName: { missing: 'اكتب اسم العميل.', 'too-long': 'اسم العميل طويل جدًا.' },
  customerPhone: { missing: 'اكتب رقم هاتف العميل.', 'not-a-phone': 'رقم الهاتف غير صحيح.' },
  numberOfPeople: { missing: 'اكتب عدد الأشخاص.', 'not-a-number': 'عدد الأشخاص يجب أن يكون رقمًا من 1 إلى 100.' },
  notes: { 'too-long': 'الملاحظات طويلة جدًا.' },
  name: { missing: 'اكتب اسم الشاليه.', 'too-long': 'اسم الشاليه طويل جدًا.' },
  description: { 'too-long': 'الوصف طويل جدًا.' },
  price: { missing: 'اكتب السعر.', 'not-a-number': 'السعر يجب أن يكون رقمًا.' },
  resort: { 'too-long': 'اسم القرية طويل جدًا.' },
  ownerContact: { 'too-long': 'رقم المالك طويل جدًا.' },
};

const WRONG_LOGIN = 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
// The connection dropped while saving, so the app cannot know whether it was saved.
const INTERRUPTED = 'انقطع الاتصال أثناء الحفظ. راجع الحجوزات قبل أن تحاول مرة أخرى.';
const UNKNOWN = 'حدث خطأ. حاول مرة أخرى.';

const ERRORS = {
  'invalid-form': 'راجع البيانات المطلوبة.',
  'permission-denied': 'ليس لديك صلاحية للقيام بذلك.',
  offline: 'لا يوجد اتصال بالإنترنت. لم يتم الحفظ.',
  unavailable: INTERRUPTED,
  'deadline-exceeded': INTERRUPTED,
  'missing-username': 'اكتب اسم المستخدم.',
  'long-username': 'اسم المستخدم طويل جدًا.',
  'auth/invalid-email': 'البريد الإلكتروني غير صحيح.',
  'auth/missing-email': 'اكتب البريد الإلكتروني.',
  'auth/missing-password': 'اكتب كلمة المرور.',
  'auth/invalid-credential': WRONG_LOGIN,
  'auth/invalid-login-credentials': WRONG_LOGIN,
  'auth/user-not-found': WRONG_LOGIN,
  'auth/wrong-password': WRONG_LOGIN,
  'auth/email-already-in-use': 'يوجد حساب بهذا البريد الإلكتروني. سجّل الدخول بدلًا من ذلك.',
  'auth/weak-password': 'كلمة المرور ضعيفة. استخدم 6 أحرف على الأقل.',
  'auth/user-disabled': 'تم إيقاف هذا الحساب.',
  'auth/too-many-requests': 'محاولات كثيرة. انتظر قليلًا ثم حاول مرة أخرى.',
  'auth/network-request-failed': 'لا يوجد اتصال بالإنترنت.',
};

/** Nights 5, 6, 7 and 10 read as "from the night of the 5th to the night of the 7th, the night of the 10th". */
export function describeNights(nights) {
  const runs = [];
  nights.forEach((night) => {
    const run = runs[runs.length - 1];
    if (run && addDays(run.last, 1) === night) run.last = night;
    else runs.push({ first: night, last: night });
  });
  return runs
    .map(({ first, last }) => (first === last ? `ليلة ${first}` : `من ليلة ${first} إلى ليلة ${last}`))
    .join('، ');
}

/** The message under one field of a form, or '' when the field is fine. */
export function fieldMessage(field, code) {
  return code ? (FIELDS[field]?.[code] ?? UNKNOWN) : '';
}

/** The message for an error that was thrown. */
export function errorMessage(error) {
  if (error.code === 'dates-taken') {
    return `هذه التواريخ محجوزة بالفعل: ${describeNights(error.details)}. اختر تواريخ أخرى.`;
  }
  return ERRORS[error.code] ?? UNKNOWN;
}

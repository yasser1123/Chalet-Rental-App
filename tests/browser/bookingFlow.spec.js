// The real flow in a real browser, against the emulator: two assistants, a customer and the admin.
// Every account and chalet comes from scripts/seedEmulator.js and is invented.
const { expect, test } = require('@playwright/test');

const PASSWORD = 'emulator-only';
const TAKEN = /هذه التواريخ محجوزة بالفعل/;

// The bookings are made next month, so the test works on any day of the year.
const nextMonth = new Date();
nextMonth.setMonth(nextMonth.getMonth() + 1, 1);
const day = (number) =>
  [nextMonth.getFullYear(), String(nextMonth.getMonth() + 1).padStart(2, '0'), String(number).padStart(2, '0')].join('-');

// The app keeps earlier screens in the page and hides them, so always look at the visible one.
const button = (page, name) => page.getByRole('button', { name, exact: true });
const field = (page, label) => page.getByLabel(label, { exact: true }).filter({ visible: true });
const text = (page, words) => page.getByText(words).filter({ visible: true });
const night = (page, number) => page.getByTestId(`calendar.day_${day(number)}`).filter({ visible: true });

async function expectNights(page, { booked = [], free = [] }) {
  for (const number of booked) await expect(night(page, number)).toHaveAttribute('aria-label', /محجوز/);
  for (const number of free) await expect(night(page, number)).not.toHaveAttribute('aria-label', /محجوز/);
}

/** A browser profile of its own, like a second person with a second phone. Says yes to every dialog. */
async function openApp(browser, path = '/') {
  const page = await (await browser.newContext()).newPage();
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto(path);
  return page;
}

async function signIn(page, uid, password = PASSWORD) {
  await field(page, 'البريد الإلكتروني').fill(`${uid}@example.com`);
  await field(page, 'كلمة المرور').fill(password);
  await button(page, 'تسجيل الدخول').click();
}

async function openChalet(page, name) {
  await page.getByTestId('card').filter({ hasText: name }).filter({ visible: true }).getByRole('button', { name: 'عرض التفاصيل' }).click();
  await expect(field(page, 'اسم الشاليه')).toHaveValue(name);
  await page.getByTestId('calendar.header.rightArrow').filter({ visible: true }).click();
}

async function openChaletAs(browser, uid, name) {
  const page = await openApp(browser);
  await signIn(page, uid);
  await button(page, 'انتقل إلى الشاشة الرئيسية').click();
  await openChalet(page, name);
  return page;
}

async function fillBooking(page, { from, to, guest }) {
  await button(page, 'تقديم حجز').click();
  await field(page, 'تاريخ بداية الإيجار:').fill(day(from));
  await field(page, 'تاريخ نهاية الإيجار:').fill(day(to));
  await field(page, 'اسم العميل').fill(guest);
  await field(page, 'رقم هاتف العميل').fill('٠١٠٠٠٠٠٠٠٠٠');
  await field(page, 'عدد الأشخاص').fill('4');
}
const submit = (page) => button(page, 'تقديم الحجز').click();

test('a failed sign-in is explained in Arabic', async ({ browser }) => {
  const page = await openApp(browser);
  await signIn(page, 'assistant', 'not the password');
  await expect(text(page, 'البريد الإلكتروني أو كلمة المرور غير صحيحة.')).toBeVisible();
  // Arabic reads from right to left, otherwise the full stop stands on the wrong side.
  await expect(text(page, 'البريد الإلكتروني أو كلمة المرور غير صحيحة.')).toHaveCSS('direction', 'rtl');
  // The name of a field stays readable, inside the page, after something is typed in it.
  await expect(page.getByTestId('text-input-outlined-label-active').filter({ hasText: 'البريد الإلكتروني' }).first()).toBeInViewport();
});

test('someone who is not signed in only gets the sign-in screen', async ({ browser }) => {
  for (const path of ['/chaletList', '/chalet/nawras', '/chaletReservationsScreen?chaletId=nawras', '/AddChalet']) {
    const page = await openApp(browser, path);
    await expect(field(page, 'كلمة المرور')).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/');
    await page.context().close();
  }
});

test('book, be refused on taken nights, see it live on another phone, cancel', async ({ browser }) => {
  const first = await openChaletAs(browser, 'assistant', 'شاليه النورس');
  const second = await openChaletAs(browser, 'assistant-2', 'شاليه النورس');

  // The first assistant books the nights 10, 11 and 12.
  await fillBooking(first, { from: 10, to: 13, guest: 'ضيف أول' });
  await submit(first);
  await expectNights(first, { booked: [10, 11, 12], free: [9, 13] });
  // The second one did nothing and sees it as well.
  await expectNights(second, { booked: [10, 11, 12], free: [9, 13] });

  // The second assistant wants the 12th too and is told which night is taken.
  await fillBooking(second, { from: 12, to: 15, guest: 'ضيف ثان' });
  await submit(second);
  await expect(text(second, TAKEN)).toContainText(`ليلة ${day(12)}`);
  await second.screenshot({ path: 'test-results/screens/refused.png' });
  await first.screenshot({ path: 'test-results/screens/calendar.png', fullPage: true });
  // An end before the start is refused with its own message.
  await field(second, 'تاريخ نهاية الإيجار:').fill(day(9));
  await submit(second);
  await expect(text(second, 'تاريخ النهاية يجب أن يكون بعد تاريخ البداية.')).toBeVisible();
  // From the 13th it works, because the first guest leaves that day.
  await field(second, 'تاريخ بداية الإيجار:').fill(day(13));
  await field(second, 'تاريخ نهاية الإيجار:').fill(day(15));
  await submit(second);
  await expectNights(second, { booked: [10, 11, 12, 13, 14], free: [9, 15] });
  await expectNights(first, { booked: [10, 11, 12, 13, 14], free: [9, 15] });

  // The first assistant cancels the first booking, and only that one goes.
  await button(first, 'عرض الحجوزات').click();
  const bookings = first.getByTestId('card').filter({ visible: true });
  await expect(bookings).toHaveCount(2);
  await expect(bookings.first()).toContainText('هاتف العميل: 01000000000');
  await first.screenshot({ path: 'test-results/screens/reservations.png' });
  await bookings.filter({ hasText: 'ضيف أول' }).getByRole('button', { name: 'حذف الحجز' }).click();
  await expect(bookings).toHaveCount(1);
  await expect(bookings).toContainText('ضيف ثان');
  await expectNights(second, { booked: [13, 14], free: [10, 11, 12, 15] });
});

test('an empty booking form says what is missing', async ({ browser }) => {
  const page = await openChaletAs(browser, 'assistant', 'شاليه المرجان');
  await button(page, 'تقديم حجز').click();
  await submit(page);
  for (const message of ['اكتب اسم العميل.', 'اكتب رقم هاتف العميل.', 'اكتب عدد الأشخاص.']) {
    await expect(text(page, message)).toBeVisible();
  }
});

test('without a connection the app says so and saves nothing', async ({ browser }) => {
  const page = await openChaletAs(browser, 'assistant', 'شاليه المرجان');
  await fillBooking(page, { from: 5, to: 7, guest: 'ضيف بلا اتصال' });
  await page.context().setOffline(true);
  await submit(page);
  await expect(text(page, 'لا يوجد اتصال بالإنترنت. لم يتم الحفظ.')).toBeVisible({ timeout: 20000 });
  await page.context().setOffline(false);

  const other = await openChaletAs(browser, 'assistant-2', 'شاليه المرجان');
  await expectNights(other, { free: [5, 6] });
  // Back online the same form works.
  await submit(page);
  await expectNights(other, { booked: [5, 6], free: [7] });
});

test('two assistants press the button at the same moment: one gets the week, the other is told', async ({ browser }) => {
  const pages = await Promise.all(['assistant', 'assistant-2'].map((uid) => openChaletAs(browser, uid, 'شاليه المرجان')));
  await Promise.all(pages.map((page, i) => fillBooking(page, { from: 20, to: 27, guest: `ضيف ${i + 1}` })));
  await Promise.all(pages.map(submit));

  // The winner is back on the chalet, the other one still has the form open with the reason.
  const outcome = (page) =>
    Promise.race([
      button(page, 'عرض الحجوزات').waitFor().then(() => 'booked'),
      text(page, TAKEN).waitFor().then(() => 'refused'),
    ]);
  expect((await Promise.all(pages.map(outcome))).sort()).toEqual(['booked', 'refused']);
});

test('a new customer sees the calendar but no guest, no phone and no booking button', async ({ browser }) => {
  const assistant = await openChaletAs(browser, 'assistant', 'شاليه النورس');
  await fillBooking(assistant, { from: 2, to: 4, guest: 'ضيف سري' });
  await submit(assistant);
  await expectNights(assistant, { booked: [2, 3] });

  const page = await openApp(browser);
  await button(page, 'هل تحتاج إلى حساب؟ إنشاء حساب').click();
  await field(page, 'اسم المستخدم').fill('زائر جديد');
  await field(page, 'البريد الإلكتروني').fill('visitor@example.com');
  await field(page, 'كلمة المرور').fill(PASSWORD);
  await button(page, 'إنشاء حساب').click();
  await expect(text(page, /زائر جديد/)).toBeVisible();

  await button(page, 'انتقل إلى الشاشة الرئيسية').click();
  await expect(text(page, /شاليه المرجان/)).toBeVisible();
  await expect(page.getByText(/شاليه تحت الصيانة/)).toHaveCount(0);
  await openChalet(page, 'شاليه النورس');
  await expectNights(page, { booked: [2, 3], free: [4] });
  await expect(text(page, 'الحجز متاح لفريق العمل فقط.')).toBeVisible();
  for (const name of ['تقديم حجز', 'عرض الحجوزات', 'تعديل', 'حذف الشاليه']) await expect(button(page, name)).toHaveCount(0);
  await expect(page.getByLabel('رقم المالك')).toHaveCount(0);

  // Opening the list of guests by its address does not help.
  await page.goto('/chaletReservationsScreen?chaletId=nawras');
  await expect(text(page, 'ليس لديك صلاحية للقيام بذلك.')).toBeVisible();
  await expect(page.getByText('ضيف سري')).toHaveCount(0);
});

test('the admin adds, edits and deletes a chalet', async ({ browser }) => {
  const customer = await openApp(browser);
  await signIn(customer, 'customer');
  await button(customer, 'انتقل إلى الشاشة الرئيسية').click();
  await expect(text(customer, /شاليه النورس/)).toBeVisible();

  const admin = await openApp(browser);
  await signIn(admin, 'admin');
  await button(admin, 'انتقل إلى الشاشة الرئيسية').click();
  await expect(text(admin, /شاليه تحت الصيانة/)).toBeVisible();

  await button(admin, 'إضافة شاليه').click();
  await button(admin, 'إضافة شاليه').click(); // the form, still empty
  await expect(text(admin, 'اكتب اسم الشاليه.')).toBeVisible();
  await field(admin, 'اسم الشاليه').fill('شاليه جديد');
  await field(admin, 'السعر').fill('١٢٠٠');
  await field(admin, 'رقم مالك الشاليه').fill('01000000000');
  await button(admin, 'إضافة شاليه').click();
  await expect(text(admin, /شاليه جديد/)).toBeVisible();
  await expect(text(customer, /شاليه جديد/)).toBeVisible();

  await openChalet(admin, 'شاليه جديد');
  await expect(field(admin, 'رقم المالك')).toHaveValue('01000000000');
  await button(admin, 'تعديل').click();
  await field(admin, 'السعر (EGP)').fill('1300');
  await button(admin, 'حفظ التغييرات').click();
  await expect(button(admin, 'تعديل')).toBeVisible();
  await expect(field(admin, 'السعر (EGP)')).toHaveValue('1300');

  await button(admin, 'حذف الشاليه').click();
  await expect(text(admin, /شاليه تحت الصيانة/)).toBeVisible();
  await expect(admin.getByText(/شاليه جديد/)).toHaveCount(0);
  await expect(customer.getByText(/شاليه جديد/)).toHaveCount(0);
});

// Every screen test starts from these: no Firebase, a router that only remembers, and a chosen role.
export const people = {
  signedOut: { loading: false, user: null, isAdmin: false, isStaff: false },
  customer: { loading: false, user: { uid: 'customer', email: 'customer@example.com' }, username: 'عميل', isAdmin: false, isStaff: false },
  assistant: { loading: false, user: { uid: 'assistant' }, isAdmin: false, isStaff: true },
  admin: { loading: false, user: { uid: 'admin' }, isAdmin: true, isStaff: true },
};

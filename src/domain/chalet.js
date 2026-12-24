import { cleanText, parseAmount } from './text.js';

/**
 * Checks the add and edit chalet forms. The owner's phone comes back apart from the chalet,
 * because everyone who signs in can read the chalet and only staff may read the phone.
 */
export function checkChaletForm(form) {
  const errors = {};
  const name = cleanText(form.name);
  const description = cleanText(form.description);
  const resort = cleanText(form.resort);
  const ownerContact = cleanText(form.ownerContact);
  const price = parseAmount(form.price);

  if (!name) errors.name = 'missing';
  else if (name.length > 100) errors.name = 'too-long';
  if (description.length > 5000) errors.description = 'too-long';
  if (!cleanText(form.price)) errors.price = 'missing';
  else if (price === null) errors.price = 'not-a-number';
  if (resort.length > 100) errors.resort = 'too-long';
  if (ownerContact.length > 100) errors.ownerContact = 'too-long';

  if (Object.keys(errors).length) return { errors, chalet: null, ownerContact: null };
  return { errors, chalet: { name, description, price, resort, isPublic: Boolean(form.isPublic) }, ownerContact };
}

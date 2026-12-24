import { checkChaletForm } from '../../src/domain/chalet';

const form = (changes = {}) => ({
  name: 'شاليه تجريبي',
  description: 'غرفتان',
  price: '1500',
  resort: 'قرية تجريبية',
  ownerContact: '01000000000',
  isPublic: true,
  ...changes,
});

test('a complete form gives the public record and, apart from it, the owner phone', () => {
  expect(checkChaletForm(form({ name: ' شاليه تجريبي ' }))).toEqual({
    errors: {},
    chalet: { name: 'شاليه تجريبي', description: 'غرفتان', price: 1500, resort: 'قرية تجريبية', isPublic: true },
    ownerContact: '01000000000',
  });
});

test.each(['', '  ', undefined])('a name of %p is missing', (name) => {
  expect(checkChaletForm(form({ name })).errors).toEqual({ name: 'missing' });
});

test.each(['', undefined])('a price of %p is missing', (price) => {
  expect(checkChaletForm(form({ price })).errors).toEqual({ price: 'missing' });
});

test.each(['abc', '-5', '1.2.3', '1e5'])('a price of %s is refused', (price) => {
  expect(checkChaletForm(form({ price })).errors).toEqual({ price: 'not-a-number' });
});

test.each([
  ['1500', 1500],
  ['1,500', 1500],
  ['1500.50', 1500.5],
  ['١٥٠٠', 1500],
  ['١٬٥٠٠٫٥', 1500.5],
  ['0', 0],
  [1500, 1500], // a price that is already a number
])('a price of %p is saved as %p', (price, saved) => {
  expect(checkChaletForm(form({ price }))).toMatchObject({ errors: {}, chalet: { price: saved } });
});

test('description, resort and owner phone may be empty', () => {
  const result = checkChaletForm({ name: 'أ', price: '1', isPublic: false });
  expect(result).toEqual({
    errors: {},
    chalet: { name: 'أ', description: '', price: 1, resort: '', isPublic: false },
    ownerContact: '',
  });
});

test('texts that are too long are refused', () => {
  expect(
    checkChaletForm(
      form({ name: 'a'.repeat(101), description: 'a'.repeat(5001), resort: 'a'.repeat(101), ownerContact: '1'.repeat(101) }),
    ).errors,
  ).toEqual({ name: 'too-long', description: 'too-long', resort: 'too-long', ownerContact: 'too-long' });
});

// Cleaning for what people type. An Arabic keyboard gives ٤ where a computer expects 4, and a
// phone number copied from a chat app brings invisible direction marks with it.

export function toWesternDigits(text) {
  return text
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0));
}

export function cleanText(value) {
  return value === undefined || value === null ? '' : String(value).trim();
}

export function cleanPhone(value) {
  return toWesternDigits(cleanText(value)).replace(/[\s().\-\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');
}

/** The number in a text, or null. Knows both the Western and the Arabic thousands and decimal signs. */
export function parseAmount(value) {
  const text = toWesternDigits(cleanText(value)).replace(/[,\u066c]/g, '').replace('\u066b', '.');
  return /^\d{1,9}(\.\d{1,2})?$/.test(text) ? Number(text) : null;
}

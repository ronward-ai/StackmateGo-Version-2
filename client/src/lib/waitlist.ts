/**
 * The pre-launch waitlist: who to tell when StackMate opens.
 *
 * The SAME shape is checked by `firestore.rules` (match /waitlist), so a
 * plausible address here is one the rules accept. Deliberately loose: a
 * missing @ or a space is a typo worth catching; anything stricter refuses
 * real addresses.
 */
export const WAITLIST_EMAIL_MAX = 254;

const PLAUSIBLE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function normaliseEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isPlausibleEmail(email: string): boolean {
  return email.length > 0 && email.length <= WAITLIST_EMAIL_MAX && PLAUSIBLE.test(email);
}

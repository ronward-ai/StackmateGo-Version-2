import { describe, it, expect } from 'vitest';
import { isPlausibleEmail, normaliseEmail, WAITLIST_EMAIL_MAX } from './waitlist';

describe('waitlist email', () => {
  it('trims and lowercases, so a pasted address is stored once', () => {
    expect(normaliseEmail('  Dave@Example.COM \n')).toBe('dave@example.com');
  });

  it('accepts ordinary addresses', () => {
    for (const e of ['a@b.co', 'dave.smith+poker@club.org.uk']) expect(isPlausibleEmail(e)).toBe(true);
  });

  it('catches the typos worth catching', () => {
    for (const e of ['', 'dave', 'dave@', 'dave@club', 'da ve@club.com', '@club.com', 'a@@b.com']) {
      expect(isPlausibleEmail(e), e).toBe(false);
    }
  });

  it('refuses anything longer than an address can be', () => {
    expect(isPlausibleEmail(`${'a'.repeat(WAITLIST_EMAIL_MAX)}@b.co`)).toBe(false);
  });
});

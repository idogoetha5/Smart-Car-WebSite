import { describe, expect, it } from 'vitest';
import { verificationContactSchema } from './contact';

describe('verification contact details', () => {
  it.each(['he', 'en'])('requires a valid email for %s', (lang) => {
    for (const email of [undefined, 'a@', 'person@example', '']) {
      const contact = verificationContactSchema.safeParse({ lang, email, address: '10 Main Road' });
      expect(contact.success).toBe(false);
      if (!contact.success) expect(contact.error.issues[0].path).toEqual(['email']);
    }
  });

  it('accepts Hebrew with email alone', () => {
    expect(verificationContactSchema.parse({ lang: 'he', email: ' guest@example.com ' }))
      .toEqual({ lang: 'he', email: 'guest@example.com' });
  });

  it('requires a non-blank address in English', () => {
    expect(verificationContactSchema.safeParse({ lang: 'en', email: 'guest@example.com', address: '   ' }).success)
      .toBe(false);
    expect(verificationContactSchema.parse({ lang: 'en', email: 'guest@example.com', address: ' 10 Main Road ' }))
      .toEqual({ lang: 'en', email: 'guest@example.com', address: '10 Main Road' });
  });
});

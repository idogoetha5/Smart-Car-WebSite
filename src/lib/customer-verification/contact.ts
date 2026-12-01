import { z } from 'zod';

export const verificationContactSchema = z.discriminatedUnion('lang', [
  z.object({ lang: z.literal('he'), email: z.string().trim().max(254).email() }),
  z.object({
    lang: z.literal('en'),
    email: z.string().trim().max(254).email(),
    address: z.string().trim().min(4).max(250),
  }),
]);

import { z } from 'zod';

/** Password rules for every account (sign-up, reset, staff and the admin tool). */
export const password = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .max(200)
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/[0-9]/, 'Password must contain a number');

export const email = z.string().trim().toLowerCase().email('Enter a valid email address').max(254);

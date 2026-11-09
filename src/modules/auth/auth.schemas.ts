import { z } from 'zod';
import { AUTH_LIMITS } from '../../constants/auth.constants.js';

/** Emails are compared case-insensitively, so they are stored lower-cased. */
const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(AUTH_LIMITS.EMAIL_MAX));

export const registerBodySchema = z.object({
  email: emailSchema,
  password: z.string().min(AUTH_LIMITS.PASSWORD_MIN).max(AUTH_LIMITS.PASSWORD_MAX),
  fullName: z.string().trim().min(1).max(AUTH_LIMITS.FULL_NAME_MAX),
});

/** Login does not re-apply the password policy: it only checks the credentials. */
export const loginBodySchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(AUTH_LIMITS.PASSWORD_MAX),
});

export const registerRequestSchemas = { body: registerBodySchema } as const;
export const loginRequestSchemas = { body: loginBodySchema } as const;

export type RegisterInput = z.output<typeof registerBodySchema>;
export type LoginInput = z.output<typeof loginBodySchema>;

import { describe, expect, it } from 'vitest';
import { AUTH_LIMITS } from '../../../src/constants/auth.constants.js';
import { loginBodySchema, registerBodySchema } from '../../../src/modules/auth/auth.schemas.js';

const validRegister = {
  email: 'Jane.Doe@Example.com',
  password: 'a-strong-password',
  fullName: '  Jane Doe  ',
};

describe('registerBodySchema', () => {
  it('trims and lower-cases the email, trims the name', () => {
    const result = registerBodySchema.parse(validRegister);

    expect(result).toEqual({
      email: 'jane.doe@example.com',
      password: 'a-strong-password',
      fullName: 'Jane Doe',
    });
  });

  it.each([
    ['invalid email', { ...validRegister, email: 'not-an-email' }],
    ['short password', { ...validRegister, password: 'x'.repeat(AUTH_LIMITS.PASSWORD_MIN - 1) }],
    ['long password', { ...validRegister, password: 'x'.repeat(AUTH_LIMITS.PASSWORD_MAX + 1) }],
    ['blank name', { ...validRegister, fullName: '   ' }],
    ['long name', { ...validRegister, fullName: 'x'.repeat(AUTH_LIMITS.FULL_NAME_MAX + 1) }],
    ['missing email', { password: validRegister.password, fullName: validRegister.fullName }],
  ])('rejects %s', (_label, body) => {
    expect(registerBodySchema.safeParse(body).success).toBe(false);
  });

  it('drops unknown keys so clients cannot choose a role', () => {
    const result = registerBodySchema.parse({ ...validRegister, role: 'admin' });

    expect(result).not.toHaveProperty('role');
  });
});

describe('loginBodySchema', () => {
  it('normalizes the email but does not apply the password policy', () => {
    const result = loginBodySchema.parse({ email: ' Jane@Example.com ', password: 'short' });

    expect(result).toEqual({ email: 'jane@example.com', password: 'short' });
  });

  it('rejects an empty password', () => {
    expect(loginBodySchema.safeParse({ email: 'a@b.co', password: '' }).success).toBe(false);
  });
});

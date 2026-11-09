import { eq } from 'drizzle-orm';
import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import { ERROR_MESSAGES } from '../../constants/error-messages.constants.js';
import type { Database } from '../../db/client.js';
import { users } from '../../db/schema/index.js';
import { isUniqueViolation } from '../../lib/errors/error-guards.js';
import { ConflictError, InternalError } from '../../lib/errors/http-errors.js';

export type UserRecord = typeof users.$inferSelect;

/** Fields the caller supplies; `id`, `role` and timestamps come from the DB. */
export interface NewUser {
  readonly email: string;
  readonly passwordHash: string;
  readonly fullName: string;
}

export interface UsersRepository {
  findByEmail(email: string): Promise<UserRecord | undefined>;
  findById(id: string): Promise<UserRecord | undefined>;
  create(input: NewUser): Promise<UserRecord>;
}

export function createUsersRepository(db: Database): UsersRepository {
  const repository: UsersRepository = {
    findByEmail: async (email) => {
      const [row] = await db.select().from(users).where(eq(users.email, email)).limit(1);
      return row;
    },

    findById: async (id) => {
      const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1);
      return row;
    },

    create: async (input) => {
      try {
        const [row] = await db.insert(users).values(input).returning();
        if (row === undefined) {
          throw new InternalError();
        }
        return row;
      } catch (error) {
        // Concurrent sign-ups with the same email: the UNIQUE constraint wins.
        if (isUniqueViolation(error)) {
          throw new ConflictError({
            code: ERROR_CODES.EMAIL_ALREADY_EXISTS,
            message: ERROR_MESSAGES.EMAIL_ALREADY_EXISTS,
          });
        }
        throw error;
      }
    },
  };

  return Object.freeze(repository);
}

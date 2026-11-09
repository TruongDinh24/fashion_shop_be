import { pgEnum } from 'drizzle-orm/pg-core';
import { LOCALES } from '../../constants/catalog.constants.js';

/** Languages a catalog row can be translated into (see `LOCALES`). */
export const localeEnum = pgEnum('locale', LOCALES);

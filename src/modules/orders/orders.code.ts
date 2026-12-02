import { randomInt as cryptoRandomInt } from 'node:crypto';
import { NO_SEPARATOR, ORDER_CODE } from '../../constants/orders.constants.js';

/** Uniform integer in `[0, maxExclusive)`. */
export type RandomInt = (maxExclusive: number) => number;

export interface OrderCodeGeneratorOptions {
  /** Defaults to `crypto.randomInt` (CSPRNG). Tests inject a deterministic one. */
  readonly randomInt?: RandomInt;
  readonly now?: () => Date;
}

export type OrderCodeGenerator = () => string;

const dateFormat = new Intl.DateTimeFormat(ORDER_CODE.DATE_LOCALE, {
  timeZone: ORDER_CODE.TIME_ZONE,
  year: ORDER_CODE.DATE_PART_DIGITS,
  month: ORDER_CODE.DATE_PART_DIGITS,
  day: ORDER_CODE.DATE_PART_DIGITS,
});

/** `yyMMdd` of `date` in the shop's time zone. */
function formatDate(date: Date): string {
  const parts = new Map(dateFormat.formatToParts(date).map((part) => [part.type, part.value]));
  return ORDER_CODE.DATE_PART_TYPES.map((type) => parts.get(type) ?? NO_SEPARATOR).join(
    NO_SEPARATOR,
  );
}

/** Codes look like `FS251110-7KQ2XM`; uniqueness is enforced by the database. */
export function createOrderCodeGenerator(
  options: OrderCodeGeneratorOptions = {},
): OrderCodeGenerator {
  const randomInt = options.randomInt ?? ((maxExclusive) => cryptoRandomInt(maxExclusive));
  const now = options.now ?? ((): Date => new Date());
  const alphabet = ORDER_CODE.ALPHABET;

  return () => {
    const random = Array.from({ length: ORDER_CODE.RANDOM_LENGTH }, () =>
      alphabet.charAt(randomInt(alphabet.length)),
    ).join(NO_SEPARATOR);
    return `${ORDER_CODE.PREFIX}${formatDate(now())}${ORDER_CODE.SEPARATOR}${random}`;
  };
}

import { ERROR_CODES } from '../../constants/error-codes.constants.js';
import {
  ORDER_DETAIL_CODES,
  ORDER_FIELDS,
  ORDER_MESSAGES,
  ORDER_STATUS_TRANSITIONS,
  ORDER_STATUSES,
  type OrderStatus,
} from '../../constants/orders.constants.js';
import { ConflictError } from '../../lib/errors/http-errors.js';

/** Statuses an order in `from` may move to. */
export function allowedNextStatuses(from: OrderStatus): readonly OrderStatus[] {
  return ORDER_STATUS_TRANSITIONS[from];
}

/** Statuses from which an order may move to `to` (used in the conditional UPDATE). */
export function statusesLeadingTo(to: OrderStatus): readonly OrderStatus[] {
  return ORDER_STATUSES.filter((from) => ORDER_STATUS_TRANSITIONS[from].includes(to));
}

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return allowedNextStatuses(from).includes(to);
}

/** 409 ORDER_STATUS_TRANSITION_INVALID with `{ from, to, allowed }` in the detail. */
export function transitionError(from: OrderStatus, to: OrderStatus): ConflictError {
  return new ConflictError({
    code: ERROR_CODES.ORDER_STATUS_TRANSITION_INVALID,
    message: ORDER_MESSAGES.STATUS_TRANSITION_INVALID,
    details: [
      {
        path: ORDER_FIELDS.STATUS,
        message: ORDER_MESSAGES.STATUS_TRANSITION_INVALID,
        code: ORDER_DETAIL_CODES.TRANSITION_INVALID,
        context: { from, to, allowed: allowedNextStatuses(from) },
      },
    ],
  });
}

export function assertTransition(from: OrderStatus, to: OrderStatus): void {
  if (!canTransition(from, to)) {
    throw transitionError(from, to);
  }
}

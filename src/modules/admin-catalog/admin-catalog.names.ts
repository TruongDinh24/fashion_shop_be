import {
  ADMIN_CATALOG_MESSAGES,
  NAME_TAKEN_DETAIL_CODE,
} from '../../constants/admin-catalog.constants.js';
import { referenceDetail } from '../admin-products/admin-products.references.js';
import type { ConflictInfo } from './admin-catalog.transaction.js';

/**
 * A name-taken 409 that points at the offending body field (`name`), so a form can flag that
 * input.
 */
export function nameTakenConflict(
  conflict: ConflictInfo,
  path: readonly (string | number)[],
): ConflictInfo {
  return Object.freeze({
    code: conflict.code,
    message: conflict.message,
    details: Object.freeze([
      referenceDetail(path, ADMIN_CATALOG_MESSAGES.NAME_TAKEN_DETAIL, NAME_TAKEN_DETAIL_CODE),
    ]),
  });
}

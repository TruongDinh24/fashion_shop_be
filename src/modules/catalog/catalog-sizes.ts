import {
  APPAREL_SIZE_ORDER,
  NUMERIC_SIZE_PATTERN,
  SIZE_GROUP,
  type SizeGroup,
} from '../../constants/catalog.constants.js';

function sizeGroup(size: string): SizeGroup {
  if (NUMERIC_SIZE_PATTERN.test(size)) {
    return SIZE_GROUP.NUMERIC;
  }
  return APPAREL_SIZE_ORDER.includes(size.toUpperCase()) ? SIZE_GROUP.APPAREL : SIZE_GROUP.OTHER;
}

function compareSizes(left: string, right: string): number {
  const leftGroup = sizeGroup(left);
  const rightGroup = sizeGroup(right);
  if (leftGroup !== rightGroup) {
    return leftGroup - rightGroup;
  }
  if (leftGroup === SIZE_GROUP.NUMERIC) {
    return Number(left) - Number(right);
  }
  if (leftGroup === SIZE_GROUP.APPAREL) {
    return (
      APPAREL_SIZE_ORDER.indexOf(left.toUpperCase()) -
      APPAREL_SIZE_ORDER.indexOf(right.toUpperCase())
    );
  }
  return left.localeCompare(right);
}

/**
 * Orders size labels for a menu: numeric sizes ascending (`8`, `8.5`, `41`), then apparel
 * sizes from small to large (`S`, `M`, `XL`), then any other label alphabetically (`Free`).
 */
export function sortSizes(sizes: readonly string[]): readonly string[] {
  return [...sizes].sort(compareSizes);
}

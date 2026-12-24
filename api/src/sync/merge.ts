import { ConflictException } from '@nestjs/common';

type Fields = Record<string, unknown>;

function plain(value: unknown): unknown {
  if (value === undefined || value === null || value === '') return null;
  if (Array.isArray(value)) return value.map(plain);
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .map(([key, item]) => [key, plain(item)] as const)
        .filter(([, item]) => item !== null)
        .sort(([left], [right]) => left.localeCompare(right)),
    );
  }
  // Forms send numbers as text.
  if (typeof value !== 'boolean' && String(value).trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  return value;
}

export function same(left: unknown, right: unknown) {
  return JSON.stringify(plain(left)) === JSON.stringify(plain(right));
}

/**
 * Joins an edit made offline with what the record is now. `base` is how the record looked on the phone
 * before the edit. A field only one side changed takes that side's value. A field both sides changed to
 * different values is a conflict, and a person has to choose.
 */
export function mergeEdit(current: Fields, base: Fields, mine: Fields) {
  const merged: Fields = { ...mine };
  const clashes: string[] = [];
  for (const field of Object.keys(base)) {
    if (same(current[field], base[field]) || same(current[field], mine[field])) continue;
    if (mine[field] === undefined || same(mine[field], base[field])) merged[field] = current[field];
    else clashes.push(field);
  }
  if (clashes.length) {
    throw new ConflictException({
      statusCode: 409,
      code: 'edit_conflict',
      message: 'Someone else changed this record while you were offline.',
      fields: clashes,
      current,
    });
  }
  return merged;
}

import { NotFoundException } from '@nestjs/common';

/** For `.catch()`: a record that is gone reads as null, and any other failure is still thrown. */
export function missingAsNull(error: unknown) {
  if (error instanceof NotFoundException) return null;
  throw error;
}

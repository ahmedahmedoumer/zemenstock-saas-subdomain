import type { ValueTransformer } from 'typeorm';

export const numericColumn: ValueTransformer = {
  to: (value: number | null) => value,
  from: (value: string | number | null) =>
    value === null || value === undefined ? 0 : Number(value),
};

export const nullableNumericColumn: ValueTransformer = {
  to: (value: number | null) => value,
  from: (value: string | number | null) =>
    value === null || value === undefined ? null : Number(value),
};

import { BadRequestException } from '@nestjs/common';

/** Request bodies are not trusted to hold text where text belongs. */
function asText(value: unknown) {
  if (typeof value === 'string') return value.trim();
  return typeof value === 'number' || typeof value === 'boolean' ? String(value) : '';
}

export function requiredText(value: string | null | undefined, label: string) {
  const text = asText(value);
  if (!text) throw new BadRequestException(`${label} is required`);
  return text;
}

export function optionalText(value: string | null | undefined) {
  return asText(value) || null;
}

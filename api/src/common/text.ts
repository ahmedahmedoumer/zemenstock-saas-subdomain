import { BadRequestException } from '@nestjs/common';

export function requiredText(value: string | null | undefined, label: string) {
  const text = value?.trim() ?? '';
  if (!text) throw new BadRequestException(`${label} is required`);
  return text;
}

export function optionalText(value: string | null | undefined) {
  const text = value?.trim() ?? '';
  return text ? text : null;
}

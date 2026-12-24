import { BadRequestException } from '@nestjs/common';
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { basename, extname, join } from 'node:path';

const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']);

export type PayslipFile = {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
};

export function savePayslip(file: PayslipFile) {
  if (!TYPES.has(file.mimetype)) throw new BadRequestException('Payslip must be a PNG, JPG, WEBP, GIF, or PDF');
  const ext = extname(file.originalname).toLowerCase();
  const safeExt = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.pdf'].includes(ext) ? (ext === '.jpeg' ? '.jpg' : ext) : '.img';
  const filename = `${randomUUID()}${safeExt}`;
  const dir = join(process.cwd(), 'uploads', 'payslips');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, filename), file.buffer);
  return `/uploads/payslips/${filename}`;
}

export function payslipUrl(value: string | null | undefined) {
  const text = value?.trim() ?? '';
  if (!text) return null;
  if (!text.startsWith('/uploads/payslips/')) throw new BadRequestException('Attach the payslip again');
  return text;
}

export function removePayslip(url: string | null | undefined) {
  if (!url?.startsWith('/uploads/payslips/')) return;
  const filePath = join(process.cwd(), 'uploads', 'payslips', basename(url));
  if (existsSync(filePath)) unlinkSync(filePath);
}

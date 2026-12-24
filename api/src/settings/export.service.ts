import { BadRequestException, Injectable } from '@nestjs/common';
import { SettingsService } from './settings.service.js';

/** Enough for a year of a busy shop, and few enough that a file is made in a moment. */
const MAX_ROWS = 20_000;

const TAX_HEADER = /discount|tax/i;

type ExportFile = { filename: string; type: string; body: Buffer };

@Injectable()
export class ExportService {
  constructor(private readonly settings: SettingsService) {}

  async build(input: { format?: string; title?: string; filename?: string; headers?: string[]; rows?: string[][] }): Promise<ExportFile> {
    const format = input.format === 'excel' ? 'excel' : input.format === 'pdf' ? 'pdf' : null;
    if (!format) throw new BadRequestException('Choose a PDF or an Excel file');
    const title = (input.title ?? 'Report').trim().slice(0, 120) || 'Report';
    const headers = (input.headers ?? []).slice(0, 16).map((header) => String(header ?? '').slice(0, 80));
    if (!headers.length) throw new BadRequestException('Choose the columns to export');
    const source = (input.rows ?? []).slice(0, MAX_ROWS);
    const settings = await this.settings.get();
    const kept = settings.taxDiscountEnabled ? headers.map((_, index) => index) : headers.map((header, index) => (TAX_HEADER.test(header) ? -1 : index)).filter((index) => index >= 0);
    const usedHeaders = kept.map((index) => headers[index] ?? '');
    const rows = source.map((row) => kept.map((index) => String(row?.[index] ?? '').slice(0, 200)));
    const filename = safeName(input.filename, format === 'pdf' ? 'report.pdf' : 'report.xls');
    if (format === 'pdf') {
      return { filename, type: 'application/pdf', body: tablePdf(settings, title, usedHeaders, rows) };
    }
    return { filename, type: 'application/vnd.ms-excel', body: Buffer.from(tableExcel(settings, title, usedHeaders, rows), 'utf8') };
  }
}

function tableExcel(
  settings: { company: string; address: string; phone: string; email: string },
  title: string,
  headers: string[],
  rows: string[][],
) {
  const banner = [settings.company, settings.address, contactLine(settings), title]
    .filter(Boolean)
    .map((line) => `<tr><td colspan="${headers.length}">${escapeHtml(line)}</td></tr>`)
    .join('');
  const head = headers.map((header) => `<th>${escapeHtml(header)}</th>`).join('');
  const body = rows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('');
  return `<table>${banner}<tr>${head}</tr>${body}</table>`;
}

function tablePdf(
  settings: { company: string; address: string; phone: string; email: string },
  title: string,
  headers: string[],
  rows: string[][],
) {
  const lines = [settings.company, settings.address, contactLine(settings), '', title, '', headers.join('  |  '), ...rows.map((row) => row.join('  |  '))];
  return pdfPages(lines.filter((line, index) => line !== '' || index < 6));
}

function contactLine(settings: { phone: string; email: string }) {
  return [settings.phone, settings.email].filter(Boolean).join(' | ');
}

function pdfPages(lines: string[]) {
  const pages: string[][] = [];
  for (let index = 0; index < Math.max(lines.length, 1); index += 42) pages.push(lines.slice(index, index + 42));
  const pageObjects = pages.map((page, index) => pageObject(index, pages.length));
  const contentObjects = pages.map((page) => contentObject(page));
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map((_, index) => `${index + 3} 0 R`).join(' ')}] /Count ${pages.length} >>`,
    ...pageObjects,
    ...contentObjects,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(body));
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = Buffer.byteLength(body);
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) body += `${String(offset).padStart(10, '0')} 00000 n \n`;
  body += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(body);
}

function pageObject(index: number, count: number) {
  const font = 3 + count * 2;
  return `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${3 + count + index} 0 R /Resources << /Font << /F1 ${font} 0 R >> >> >>`;
}

function contentObject(lines: string[]) {
  const commands = ['BT', '/F1 10 Tf', '40 800 Td', '14 TL'];
  for (const line of lines) commands.push(`(${pdfText(line)}) Tj`, 'T*');
  commands.push('ET');
  const stream = commands.join('\n');
  return `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`;
}

function pdfText(value: string) {
  return value.replace(/[^\x20-\x7E]/g, ' ').slice(0, 110).replace(/[()\\]/g, (char) => `\\${char}`);
}

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function safeName(value: string | undefined, fallback: string) {
  const name = (value ?? '').trim().replace(/[^a-z0-9._-]+/gi, '-').replace(/^-+|-+$/g, '');
  return name || fallback;
}

import { BadRequestException } from '@nestjs/common';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function headerKey(value: string) {
  return value.trim().toLowerCase().replace(/[\s_]+/g, '');
}

export function readTabular(buffer: Buffer, filename = '') {
  const name = filename.toLowerCase();
  if (name.endsWith('.xlsx')) return readXlsx(buffer);
  if (name.endsWith('.pdf')) return readPdf(buffer);
  const text = buffer.toString('utf8');
  if (/<table[\s>]/i.test(text)) return readHtmlTable(text);
  return parseCsv(text);
}

export function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const source = text.replace(/^\uFEFF/, '');
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else quoted = false;
      } else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (char !== '\r') cell += char;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((line) => line.some((value) => value.trim()));
}

function readHtmlTable(html: string) {
  const table = html.match(/<table[\s\S]*?<\/table>/i)?.[0] ?? '';
  const rows = [...table.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((match) =>
    [...match[0].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((cell) =>
      decodeXml(cell[1].replace(/<[^>]+>/g, '')).trim(),
    ),
  );
  return rows.filter((line) => line.some((value) => value.trim()));
}

function readXlsx(buffer: Buffer) {
  return withTempFile(buffer, 'book.xlsx', (file) => {
    let shared = '';
    try {
      shared = execFileSync('unzip', ['-p', file, 'xl/sharedStrings.xml'], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
    } catch {
      shared = '';
    }
    let sheet = '';
    try {
      sheet = execFileSync('unzip', ['-p', file, 'xl/worksheets/sheet1.xml'], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
    } catch {
      throw new BadRequestException('Could not read this Excel file. Save it as CSV and import that.');
    }
    const strings = [...shared.matchAll(/<si\b[\s\S]*?<\/si>/g)].map((item) =>
      [...item[0].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((part) => decodeXml(part[1])).join(''),
    );
    const grid = new Map<number, Map<number, string>>();
    for (const match of sheet.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const attrs = match[1];
      const body = match[2];
      const ref = attrs.match(/\br="([A-Z]+)(\d+)"/);
      if (!ref) continue;
      const column = columnIndex(ref[1]);
      const rowIndex = Number(ref[2]) - 1;
      const kind = attrs.match(/\bt="([^"]+)"/)?.[1] ?? '';
      const raw = body.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? body.match(/<t[^>]*>([\s\S]*?)<\/t>/)?.[1] ?? '';
      const value = kind === 's' ? strings[Number(raw)] ?? '' : decodeXml(raw);
      const line = grid.get(rowIndex) ?? new Map<number, string>();
      line.set(column, value);
      grid.set(rowIndex, line);
    }
    const indexes = [...grid.keys()].sort((left, right) => left - right);
    return indexes.map((index) => {
      const line = grid.get(index) ?? new Map();
      const width = Math.max(-1, ...line.keys()) + 1;
      return Array.from({ length: width }, (_, column) => line.get(column) ?? '');
    });
  });
}

function readPdf(buffer: Buffer) {
  return withTempFile(buffer, 'sheet.pdf', (file) => {
    let text = '';
    try {
      text = execFileSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
    } catch {
      throw new BadRequestException('Could not read this PDF. Import a CSV or Excel file instead.');
    }
    const rows = text
      .split(/\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => (line.includes(',') ? parseCsv(line)[0] ?? [] : line.split(/\s{2,}/).map((cell) => cell.trim())));
    if (rows.length < 2) throw new BadRequestException('This PDF does not contain a table. Import a CSV or Excel file instead.');
    return rows;
  });
}

function withTempFile<T>(buffer: Buffer, name: string, read: (file: string) => T) {
  const dir = mkdtempSync(join(tmpdir(), 'zemen-sheet-'));
  const file = join(dir, name);
  try {
    writeFileSync(file, buffer);
    return read(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function columnIndex(letters: string) {
  return [...letters].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}

function decodeXml(value: string) {
  return value
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&');
}

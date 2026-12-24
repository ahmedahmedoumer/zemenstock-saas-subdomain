import { BadRequestException } from '@nestjs/common';
import { headerKey, readTabular } from './sheet.js';

export type ImportedTrade = {
  reference: string;
  party: string;
  warehouse: string;
  paymentStatus: string;
  paymentMethod: string;
  paidAmount: string;
  lines: { productCode: string; qty: string; unitPrice: string; discount: string }[];
  firstRow: number;
};

export function readTradeSheet(buffer: Buffer, filename: string, partyColumn: string) {
  const rows = readTabular(buffer, filename);
  if (rows.length < 2) throw new BadRequestException('The file needs a header and at least one line');
  const header = rows[0].map((cell) => headerKey(cell));
  const partyKey = headerKey(partyColumn);
  const qtyKey = firstHeader(header, ['qty', 'quantity']);
  const priceKey = firstHeader(header, ['unitprice', 'price']);
  const codeKey = firstHeader(header, ['productcode', 'code']);
  for (const [column, label] of [
    [partyKey, partyColumn],
    ['warehouse', 'warehouse'],
    [codeKey, 'product code'],
    [qtyKey, 'qty'],
    [priceKey, 'unit price'],
  ] as const) {
    if (!column || !header.includes(column)) throw new BadRequestException(`The file must include a ${label} column`);
  }
  const cell = (row: string[], column: string) => {
    const position = header.indexOf(column);
    return position < 0 ? '' : (row[position] ?? '').trim();
  };
  const groups = new Map<string, ImportedTrade>();
  const errors: string[] = [];
  rows.slice(1).forEach((row, index) => {
    const rowNumber = index + 2;
    const party = cell(row, partyKey);
    const warehouse = cell(row, 'warehouse');
    const productCode = cell(row, codeKey);
    const qty = cell(row, qtyKey);
    const unitPrice = cell(row, priceKey);
    if (!party && !warehouse && !productCode && !qty && !unitPrice) return;
    const reference = cell(row, 'reference') || `row-${rowNumber}`;
    const current = groups.get(reference.toLowerCase()) ?? {
      reference: cell(row, 'reference'),
      party,
      warehouse,
      paymentStatus: cell(row, 'paymentstatus') || 'pending',
      paymentMethod: cell(row, 'paymentmethod'),
      paidAmount: cell(row, 'paidamount'),
      lines: [],
      firstRow: rowNumber,
    };
    if (current.party.toLowerCase() !== party.toLowerCase() || current.warehouse.toLowerCase() !== warehouse.toLowerCase()) {
      errors.push(`Row ${rowNumber}: ${partyColumn} and warehouse must match the other lines for ${reference}`);
      return;
    }
    current.lines.push({ productCode, qty, unitPrice, discount: cell(row, 'discount') });
    groups.set(reference.toLowerCase(), current);
  });
  return { documents: [...groups.values()], errors };
}

function firstHeader(header: string[], names: string[]) {
  return names.find((name) => header.includes(name)) ?? '';
}

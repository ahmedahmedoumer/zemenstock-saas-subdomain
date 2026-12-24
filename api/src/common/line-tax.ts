import { round2 } from './money.js';

export type TaxType = 'inclusive' | 'exclusive';

export function taxTypeOf(value: unknown): TaxType {
  return value === 'inclusive' ? 'inclusive' : 'exclusive';
}

export function tradeUnit(
  kind: 'sale' | 'purchase',
  product: { unit: string; salesUnit?: string | null; purchaseUnit?: string | null },
  supplied?: unknown,
) {
  const given = typeof supplied === 'string' ? supplied.trim() : '';
  if (given) return given;
  const preferred = kind === 'sale' ? product.salesUnit : product.purchaseUnit;
  return (preferred || product.unit || '').trim();
}

export function taxOnNet(net: number, ratePercent: number, taxType: TaxType) {
  const rate = Math.max(Number(ratePercent) || 0, 0) / 100;
  if (taxType === 'inclusive') return round2(rate === 0 ? 0 : net - net / (1 + rate));
  return round2(Math.max(net, 0) * rate);
}

export function payableAmount(net: number, tax: number, taxType: TaxType) {
  return taxType === 'inclusive' ? round2(net) : round2(net + Math.max(tax, 0));
}

export function resolveLineTax(input: {
  qty: number;
  unitPrice: number;
  discount: number;
  suppliedTax?: unknown;
  suppliedType?: unknown;
  productRate: number;
  productType: unknown;
}) {
  const gross = round2(input.qty * input.unitPrice);
  const discount = round2(Math.min(Math.max(input.discount, 0), gross));
  const net = round2(gross - discount);
  const taxType =
    input.suppliedType === 'inclusive' || input.suppliedType === 'exclusive' ? input.suppliedType : taxTypeOf(input.productType);
  const supplied = Number(input.suppliedTax);
  const omitted = input.suppliedTax === undefined || input.suppliedTax === null || input.suppliedTax === '';
  const tax = omitted ? taxOnNet(net, input.productRate, taxType) : round2(Number.isFinite(supplied) ? supplied : Number.NaN);
  return { discount, net, tax, taxType, payable: payableAmount(net, tax, taxType) };
}

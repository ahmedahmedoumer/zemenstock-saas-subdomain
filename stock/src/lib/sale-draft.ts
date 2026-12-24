export const SALE_DRAFT_KEY = "zemen-sale-draft";

export type SaleDraft = {
  partyId: string;
  warehouseId: string;
  discount: number;
  lines: {
    productId: string;
    name: string;
    code: string;
    qty: number;
    unitPrice: number;
    discount: number;
  }[];
};

export function saveSaleDraft(draft: SaleDraft) {
  sessionStorage.setItem(SALE_DRAFT_KEY, JSON.stringify(draft));
}

export function takeSaleDraft(): SaleDraft | null {
  const raw = sessionStorage.getItem(SALE_DRAFT_KEY);
  if (!raw) return null;
  sessionStorage.removeItem(SALE_DRAFT_KEY);
  try {
    return JSON.parse(raw) as SaleDraft;
  } catch {
    return null;
  }
}

import { Product } from "@/lib/api";

function alertLines(product: Product, warehouseId: string) {
  return product.stocks.filter((stock) => stock.tracked && stock.stockAlert != null && (!warehouseId || stock.warehouseId === warehouseId));
}

export function alertLevel(product: Product, warehouseId: string) {
  const lines = alertLines(product, warehouseId);
  if (lines.length) return Math.min(...lines.map((stock) => stock.stockAlert ?? 0));
  return product.stockAlert;
}

export function isLowStock(product: Product, warehouseId: string) {
  const lines = alertLines(product, warehouseId);
  if (lines.length || product.stocks.some((stock) => stock.stockAlert != null)) {
    return lines.some((stock) => stock.qty <= (stock.stockAlert ?? 0));
  }
  if (product.stockAlert == null) return false;
  if (!warehouseId) return product.totalQty <= product.stockAlert;
  const stock = product.stocks.find((line) => line.warehouseId === warehouseId && line.tracked);
  return Boolean(stock && stock.qty <= product.stockAlert);
}

export function warehouseQty(product: Product, warehouseId: string | null) {
  if (!warehouseId) return 0;
  return product.stocks.find((stock) => stock.warehouseId === warehouseId)?.qty ?? 0;
}

export function quantityOf(product: Product, warehouseId: string) {
  if (!warehouseId) return product.totalQty;
  return product.stocks.find((stock) => stock.warehouseId === warehouseId)?.qty ?? 0;
}

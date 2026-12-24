import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { In, type EntityManager } from 'typeorm';
import { Product } from '../products/entities/product.entity.js';
import { Stock } from '../products/entities/stock.entity.js';
import { currentActor } from './actor.js';
import { round2 } from './money.js';

export function stockTotal(stocks: { qty: number }[]) {
  return round2(stocks.reduce((sum, line) => sum + Number(line.qty), 0));
}

/** The document behind a stock change, as its movements will name it. */
export type StockSource = {
  kind: 'opening' | 'sale' | 'purchase' | 'sale-return' | 'purchase-return' | 'transfer' | 'adjustment' | 'production' | 'product-removed';
  id?: string;
  reference?: string;
  /** The change takes back what this document did before. */
  undo?: boolean;
};

/**
 * Names the document behind the stock changes that follow in this transaction. The database records
 * each change by itself, and reads the name from here.
 */
export async function nameStockSource(manager: EntityManager, source: StockSource) {
  await manager.query(`select set_config('app.stock_source', $1, true)`, [JSON.stringify({ ...source, actor: currentActor() })]);
}

export async function applyStock(
  manager: EntityManager,
  warehouseId: string,
  lines: { productId: string; qty: number }[],
  direction: 1 | -1,
  source: StockSource,
  options?: { allowNegative?: boolean },
) {
  const totals = new Map<string, number>();
  for (const line of lines) {
    totals.set(line.productId, round2((totals.get(line.productId) ?? 0) + line.qty));
  }
  if (totals.size === 0) return;
  await nameStockSource(manager, source);

  const ids = [...totals.keys()];
  // Locked in one order, so two sales of the same products wait for each other instead of deadlocking.
  const products = await manager.find(Product, {
    where: { id: In(ids) },
    order: { id: 'ASC' },
    lock: { mode: 'pessimistic_write' },
  });
  const productMap = new Map(products.map((product) => [product.id, product]));
  const stocks = await manager
    .createQueryBuilder(Stock, 'stock')
    .setLock('pessimistic_write')
    .where('stock.productId IN (:...ids)', { ids })
    .andWhere('stock.warehouseId = :warehouseId', { warehouseId })
    .getMany();
  const stockMap = new Map(stocks.map((stock) => [stock.productId, stock]));

  for (const [productId, qty] of totals) {
    const product = productMap.get(productId);
    if (!product) throw new BadRequestException('A product on this document no longer exists');
    if (direction < 0 && !options?.allowNegative) {
      const available = stockMap.get(productId)?.qty ?? 0;
      if (available + 0.0001 < qty) {
        throw new BadRequestException(`${product.name} does not have enough stock in this warehouse`);
      }
    }
  }

  const now = new Date();
  for (const [productId, qty] of totals) {
    const product = productMap.get(productId);
    if (!product) continue;
    const stock = stockMap.get(productId);
    const next = round2((stock?.qty ?? 0) + qty * direction);
    if (stock) {
      stock.qty = next;
      await manager.save(stock);
    } else {
      await manager.save(Stock, {
        id: randomUUID(),
        productId,
        warehouseId,
        qty: next,
      });
    }
    product.updatedAt = now;
    await manager.save(product);
  }
}

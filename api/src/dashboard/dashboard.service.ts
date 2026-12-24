import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, In, Repository } from 'typeorm';
import { allocateExpense, eachDay, inRange, parseDay } from '../common/dates.js';
import { asDay, iso, round2 } from '../common/money.js';
import { Expense } from '../expenses/entities/expense.entity.js';
import { Product } from '../products/entities/product.entity.js';
import type { TradeView } from '../common/trade.engine.js';
import { Purchase } from '../purchases/entities/purchase.entity.js';
import { Sale } from '../sales/entities/sale.entity.js';
import { PurchasesService } from '../purchases/purchases.service.js';
import { StockReturnLine } from '../returns/entities/stock-return-line.entity.js';
import { StockReturn } from '../returns/entities/stock-return.entity.js';
import { SalesService } from '../sales/sales.service.js';
import { Transaction } from '../transactions/entities/transaction.entity.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import { DashboardQueryDto } from './dto/dashboard-query.dto.js';

@Injectable()
export class DashboardService {
  constructor(
    private readonly purchases: PurchasesService,
    private readonly sales: SalesService,
    @InjectRepository(Expense)
    private readonly expenses: Repository<Expense>,
    @InjectRepository(Transaction)
    private readonly transactions: Repository<Transaction>,
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
    @InjectRepository(Warehouse)
    private readonly warehouses: Repository<Warehouse>,
  ) {}

  async report(query: DashboardQueryDto) {
    const from = parseDay(query.from, 'Start date');
    const to = parseDay(query.to, 'End date');
    if (from > to) throw new BadRequestException('Start date must be on or before the end date');
    const days = eachDay(from, to);
    if (days.length > 366) throw new BadRequestException('Choose a range of 366 days or less');

    const created = Between(new Date(`${from}T00:00:00.000Z`), new Date(`${to}T23:59:59.999Z`));
    const manager = this.transactions.manager;
    const [sales, purchases, expenses, transactions, products, warehouses, returns] = await Promise.all([
      this.sales.findAll({ from, to }) as Promise<TradeView[]>,
      this.purchases.findAll({ from, to }) as Promise<TradeView[]>,
      this.expenses.find(),
      this.transactions.find({ where: { createdAt: created } }),
      this.products.find({ select: { id: true, cost: true } }),
      this.warehouses.find(),
      manager.find(StockReturn, { where: { createdAt: created } }),
    ]);
    const warehouseId = query.warehouseId?.trim() ?? '';
    if (warehouseId && !warehouses.some((warehouse) => warehouse.id === warehouseId)) {
      throw new BadRequestException('Choose a warehouse');
    }
    const allowedWarehouses = (query.warehouseIds ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);
    const actorId = query.actorId?.trim() ?? '';
    const includeProfit = query.includeProfit !== '0' && query.includeProfit !== 'false';
    const inWarehouse = (id: string) => {
      if (warehouseId && id !== warehouseId) return false;
      if (allowedWarehouses.length && !allowedWarehouses.includes(id)) return false;
      return true;
    };
    const owned = (createdById: string | null | undefined) => !actorId || createdById === actorId;
    const salesDocs = sales.filter(
      (document) => owned(document.createdById) && inWarehouse(document.warehouseId) && inRange(document.createdAt, from, to),
    );
    const purchaseDocs = purchases.filter(
      (document) => owned(document.createdById) && inWarehouse(document.warehouseId) && inRange(document.createdAt, from, to),
    );
    const salesTotal = round2(salesDocs.reduce((sum, document) => sum + document.grandTotal, 0));
    const purchasesTotal = round2(purchaseDocs.reduce((sum, document) => sum + document.grandTotal, 0));
    const costOf = new Map(products.map((product) => [product.id, Number(product.cost)]));
    const cogs = round2(
      salesDocs.reduce(
        (sum, document) =>
          sum + document.lines.reduce((lineSum, line) => lineSum + line.qty * (costOf.get(line.productId) ?? 0), 0),
        0,
      ),
    );
    let expenseTotal = 0;
    for (const expense of expenses) {
      if (!owned(expense.createdById) || !inWarehouse(expense.warehouseId)) continue;
      for (const slice of allocateExpense({
        schedule: expense.schedule,
        date: asDay(expense.date),
        startDate: asDay(expense.startDate),
        endDate: asDay(expense.endDate),
        amount: Number(expense.amount),
      })) {
        if (slice.date < from || slice.date > to) continue;
        expenseTotal = round2(expenseTotal + slice.amount);
      }
    }
    const counted = new Map(
      returns.filter((row) => owned(row.createdById) && inWarehouse(row.warehouseId)).map((row) => [row.id, row] as const),
    );
    const returnedLines = counted.size ? await manager.find(StockReturnLine, { where: { documentId: In([...counted.keys()]) } }) : [];
    let salesReturn = 0;
    let purchasesReturn = 0;
    // The goods came back, so what they cost is not spent.
    let returnedCost = 0;
    for (const line of returnedLines) {
      const amount = round2(Number(line.qty) * Number(line.unitPrice) - Number(line.discount));
      if (counted.get(line.documentId)?.kind === 'sale') {
        salesReturn = round2(salesReturn + amount);
        returnedCost += Number(line.qty) * (costOf.get(line.productId) ?? 0);
      } else purchasesReturn = round2(purchasesReturn + amount);
    }
    const profit = includeProfit ? round2(salesTotal - salesReturn - (cogs - returnedCost) - expenseTotal) : 0;
    const salesByDay = new Map<string, number>();
    const purchasesByDay = new Map<string, number>();
    for (const document of salesDocs) {
      const day = document.createdAt.slice(0, 10);
      salesByDay.set(day, round2((salesByDay.get(day) ?? 0) + document.grandTotal));
    }
    for (const document of purchaseDocs) {
      const day = document.createdAt.slice(0, 10);
      purchasesByDay.set(day, round2((purchasesByDay.get(day) ?? 0) + document.grandTotal));
    }
    const [saleWarehouse, purchaseWarehouse] = await Promise.all([
      this.warehousesOf(Sale, sales, transactions, 'sale'),
      this.warehousesOf(Purchase, purchases, transactions, 'purchase'),
    ]);
    const expenseWarehouse = new Map(expenses.map((expense) => [expense.id, expense.warehouseId]));
    const sentByDay = new Map<string, number>();
    const receivedByDay = new Map<string, number>();
    for (const transaction of transactions) {
      const day = iso(transaction.createdAt).slice(0, 10);
      if (day < from || day > to) continue;
      const sourceWarehouse =
        transaction.source === 'sale'
          ? saleWarehouse.get(transaction.sourceId) ?? null
          : transaction.source === 'purchase'
            ? purchaseWarehouse.get(transaction.sourceId) ?? null
            : expenseWarehouse.get(transaction.sourceId) ?? null;
      if (!sourceWarehouse || !inWarehouse(sourceWarehouse)) continue;
      if (!owned(transaction.createdById)) continue;
      const bucket = transaction.direction === 'out' ? sentByDay : receivedByDay;
      bucket.set(day, round2((bucket.get(day) ?? 0) + Number(transaction.amount)));
    }
    const series = days.map((date) => ({
      date,
      sales: salesByDay.get(date) ?? 0,
      purchases: purchasesByDay.get(date) ?? 0,
      sent: sentByDay.get(date) ?? 0,
      received: receivedByDay.get(date) ?? 0,
    }));
    const productTotals = new Map<string, { id: string; name: string; qty: number; amount: number }>();
    for (const document of salesDocs) {
      for (const line of document.lines) {
        const share = document.subtotal <= 0 ? 0 : round2((line.lineTotal / document.subtotal) * document.grandTotal);
        const current = productTotals.get(line.productId) ?? {
          id: line.productId,
          name: line.productName,
          qty: 0,
          amount: 0,
        };
        current.qty = round2(current.qty + line.qty);
        current.amount = round2(current.amount + share);
        productTotals.set(line.productId, current);
      }
    }
    const customerTotals = new Map<string, { id: string; name: string; amount: number }>();
    for (const document of salesDocs) {
      const current = customerTotals.get(document.partyId) ?? {
        id: document.partyId,
        name: document.partyName,
        amount: 0,
      };
      current.amount = round2(current.amount + document.grandTotal);
      customerTotals.set(document.partyId, current);
    }
    const recentSales = [...salesDocs]
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .slice(0, 5)
      .map((document) => ({
        id: document.id,
        reference: document.reference,
        customer: document.partyName,
        warehouse: document.warehouseName,
        total: document.grandTotal,
        paid: document.paidAmount,
        due: document.due,
        paymentStatus: document.paymentStatus,
        date: document.createdAt.slice(0, 10),
      }));
    return {
      from,
      to,
      sales: salesTotal,
      purchases: purchasesTotal,
      salesReturn,
      purchasesReturn,
      expenses: expenseTotal,
      profit,
      series,
      topProducts: [...productTotals.values()].sort((left, right) => right.amount - left.amount).slice(0, 5),
      topCustomers: [...customerTotals.values()].sort((left, right) => right.amount - left.amount).slice(0, 5),
      recentSales,
    };
  }

  /** The warehouse behind each payment. A payment can be for a document from before the chosen days. */
  private async warehousesOf(
    entity: typeof Sale | typeof Purchase,
    loaded: TradeView[],
    transactions: Transaction[],
    source: Transaction['source'],
  ) {
    const found = new Map(loaded.map((document) => [document.id, document.warehouseId]));
    const missing = new Set(transactions.filter((row) => row.source === source && !found.has(row.sourceId)).map((row) => row.sourceId));
    if (!missing.size) return found;
    const rows = await this.transactions.manager.find<Sale | Purchase>(entity, {
      where: { id: In([...missing]) },
      select: { id: true, warehouseId: true },
    });
    for (const row of rows) found.set(row.id, row.warehouseId);
    return found;
  }
}

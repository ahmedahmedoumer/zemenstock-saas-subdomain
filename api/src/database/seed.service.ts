import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { existsSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { Bank } from '../banks/entities/bank.entity.js';
import type { ExpenseSchedule, PaymentMethod, PaymentStatus, PersonRole, TransferStatus } from '../common/enums.js';
import { ExpenseCategory } from '../expense-categories/entities/expense-category.entity.js';
import { Expense } from '../expenses/entities/expense.entity.js';
import { Person } from '../people/entities/person.entity.js';
import { Product } from '../products/entities/product.entity.js';
import { Stock } from '../products/entities/stock.entity.js';
import { PurchaseLine } from '../purchases/entities/purchase-line.entity.js';
import { Purchase } from '../purchases/entities/purchase.entity.js';
import { SaleLine } from '../sales/entities/sale-line.entity.js';
import { Sale } from '../sales/entities/sale.entity.js';
import { Transaction } from '../transactions/entities/transaction.entity.js';
import { TransferLine } from '../transfers/entities/transfer-line.entity.js';
import { Transfer } from '../transfers/entities/transfer.entity.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';

type JsonStock = { warehouseId: string; qty: number };
type JsonProduct = {
  id: string;
  name: string;
  genericName?: string | null;
  code: string;
  cost: number;
  price: number;
  unit: string;
  initialQty?: number;
  warehouseId: string;
  stocks?: JsonStock[];
  category?: string | null;
  brand?: string | null;
  stockAlert?: number | null;
  imageUrl?: string | null;
  createdAt?: string;
  updatedAt?: string;
};
type JsonPerson = {
  id: string;
  role: PersonRole;
  name: string;
  phone?: string | null;
  email?: string | null;
  warehouseId?: string | null;
};
type JsonTrade = {
  id: string;
  reference: string;
  partyId: string;
  warehouseId: string;
  lines: { productId: string; qty: number; unitPrice: number }[];
  discount: number;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod | null;
  bankId: string | null;
  paidAmount: number;
  createdAt: string;
};
type JsonStore = {
  warehouses?: { id: string; name: string }[];
  products?: JsonProduct[];
  people?: JsonPerson[];
  banks?: { id: string; name: string; accountNumber?: string | null }[];
  purchases?: JsonTrade[];
  sales?: JsonTrade[];
  transactions?: {
    id: string;
    source: 'purchase' | 'sale' | 'expense';
    sourceId: string;
    reference: string;
    partyName: string;
    method: PaymentMethod;
    bankId: string | null;
    direction: 'in' | 'out';
    amount: number;
    createdAt: string;
  }[];
  transfers?: {
    id: string;
    reference: string;
    fromWarehouseId: string;
    toWarehouseId: string;
    lines: { productId: string; qty: number }[];
    status: TransferStatus;
    approvedBy: string | null;
    createdAt: string;
    decidedAt: string | null;
  }[];
  expenseCategories?: { id: string; name: string }[];
  expenses?: {
    id: string;
    reference: string;
    categoryId: string;
    warehouseId: string;
    amount: number;
    paymentMethod: PaymentMethod;
    bankId: string | null;
    details: string | null;
    schedule: ExpenseSchedule;
    date: string | null;
    startDate: string | null;
    endDate: string | null;
    createdAt: string;
  }[];
};

@Injectable()
export class SeedService implements OnModuleInit {
  private readonly logger = new Logger(SeedService.name);

  constructor(private readonly dataSource: DataSource) {}

  async onModuleInit() {
    const count = await this.dataSource.getRepository(Warehouse).count();
    if (count > 0) {
      this.logger.log('PostgreSQL already has data');
      return;
    }
    if (process.env.NODE_ENV === 'production' && process.env.SEED_DEMO_DATA !== 'true') {
      this.logger.log('Skipped demo catalog seed in production');
      return;
    }
    const data = this.readStore();
    const base = new Date('2026-01-01T00:00:00.000Z').getTime();
    await this.dataSource.transaction(async (manager) => {
      await manager.save(
        Warehouse,
        (data.warehouses ?? []).map((warehouse, index) => ({
          id: warehouse.id,
          name: warehouse.name,
          createdAt: new Date(base + index * 1000),
        })),
      );
      await manager.save(
        Bank,
        (data.banks ?? []).map((bank, index) => ({
          id: bank.id,
          name: bank.name,
          accountNumber: bank.accountNumber ?? null,
          createdAt: new Date(base + index * 1000),
        })),
      );
      const ownerEmail = (process.env.ADMIN_EMAIL ?? 'admin@zemenstock.local').trim().toLowerCase();
      await manager.save(
        Person,
        (data.people ?? []).map((person, index) => {
          const isOwner = person.role === 'user' && (person.email ?? '').trim().toLowerCase() === ownerEmail;
          return {
            id: person.id,
            role: person.role,
            name: person.name,
            phone: person.phone ?? null,
            email: person.email ?? null,
            warehouseId: isOwner ? null : person.role === 'user' ? person.warehouseId ?? null : null,
            warehouseIds: [],
            allWarehouses: isOwner,
            permissionGroupId: isOwner ? 'admin' : null,
            owner: isOwner,
            createdAt: new Date(base + index * 1000),
          };
        }),
      );
      await manager.save(
        ExpenseCategory,
        (data.expenseCategories ?? []).map((category, index) => ({
          id: category.id,
          name: category.name,
          createdAt: new Date(base + index * 1000),
        })),
      );
      const now = new Date();
      await manager.save(
        Product,
        (data.products ?? []).map((product) => ({
          id: product.id,
          name: product.name,
          genericName: product.genericName ?? null,
          code: product.code,
          cost: Number(product.cost) || 0,
          price: Number(product.price) || 0,
          unit: product.unit,
          warehouseId: product.warehouseId,
          category: product.category ?? null,
          brand: product.brand ?? null,
          stockAlert: product.stockAlert ?? null,
          imageUrl: product.imageUrl ?? null,
          createdAt: product.createdAt ? new Date(product.createdAt) : now,
          updatedAt: product.updatedAt ? new Date(product.updatedAt) : now,
        })),
      );
      const stocks = (data.products ?? []).flatMap((product) => {
        const lines =
          product.stocks && product.stocks.length > 0
            ? product.stocks
            : [{ warehouseId: product.warehouseId, qty: Number(product.initialQty) || 0 }];
        return lines.map((line) => ({
          id: randomUUID(),
          productId: product.id,
          warehouseId: line.warehouseId,
          qty: Number(line.qty) || 0,
        }));
      });
      if (stocks.length) await manager.save(Stock, stocks);
      await this.saveTrades(manager, Purchase, PurchaseLine, data.purchases ?? []);
      await this.saveTrades(manager, Sale, SaleLine, data.sales ?? []);
      if (data.transfers?.length) {
        await manager.save(
          Transfer,
          data.transfers.map((transfer) => ({
            id: transfer.id,
            reference: transfer.reference,
            fromWarehouseId: transfer.fromWarehouseId,
            toWarehouseId: transfer.toWarehouseId,
            status: transfer.status,
            approvedBy: transfer.approvedBy,
            createdAt: new Date(transfer.createdAt),
            decidedAt: transfer.decidedAt ? new Date(transfer.decidedAt) : null,
          })),
        );
        await manager.save(
          TransferLine,
          data.transfers.flatMap((transfer) =>
            transfer.lines.map((line) => ({
              id: randomUUID(),
              documentId: transfer.id,
              productId: line.productId,
              qty: Number(line.qty) || 0,
            })),
          ),
        );
      }
      if (data.expenses?.length) {
        await manager.save(
          Expense,
          data.expenses.map((expense) => ({
            ...expense,
            createdAt: new Date(expense.createdAt),
          })),
        );
      }
      if (data.transactions?.length) {
        await manager.save(
          Transaction,
          data.transactions.map((transaction) => ({
            ...transaction,
            createdAt: new Date(transaction.createdAt),
          })),
        );
      }
    });
    this.logger.log('Seeded PostgreSQL from the catalog store');
  }

  private async saveTrades(
    manager: DataSource['manager'],
    document: typeof Purchase | typeof Sale,
    line: typeof PurchaseLine | typeof SaleLine,
    rows: JsonTrade[],
  ) {
    if (!rows.length) return;
    await manager.save(
      document,
      rows.map((row) => ({
        id: row.id,
        reference: row.reference,
        partyId: row.partyId,
        warehouseId: row.warehouseId,
        discount: Number(row.discount) || 0,
        paymentStatus: row.paymentStatus,
        paymentMethod: row.paymentMethod,
        bankId: row.bankId,
        paidAmount: Number(row.paidAmount) || 0,
        createdAt: new Date(row.createdAt),
      })),
    );
    await manager.save(
      line,
      rows.flatMap((row) =>
        row.lines.map((item, index) => ({
          id: randomUUID(),
          documentId: row.id,
          productId: item.productId,
          qty: Number(item.qty) || 0,
          unitPrice: Number(item.unitPrice) || 0,
          sortOrder: index,
        })),
      ),
    );
  }

  private readStore(): JsonStore {
    const file = join(process.cwd(), 'data', 'store.json');
    if (!existsSync(file)) return this.defaults();
    return JSON.parse(readFileSync(file, 'utf8')) as JsonStore;
  }

  private defaults(): JsonStore {
    const now = new Date().toISOString();
    return {
      warehouses: [
        { id: 'wh-store', name: 'Store Warehouse' },
        { id: 'wh-main', name: 'Main Warehouse' },
      ],
      products: [
        {
          id: 'seed-product-one',
          name: 'product one',
          genericName: 'product one',
          code: 'product one',
          cost: 12,
          price: 18,
          unit: 'Piece',
          initialQty: 6,
          warehouseId: 'wh-store',
          stocks: [{ warehouseId: 'wh-store', qty: 6 }],
          category: null,
          brand: null,
          stockAlert: 10,
          imageUrl: null,
          createdAt: now,
          updatedAt: now,
        },
      ],
      people: [
        { id: 'sup-generic', role: 'supplier', name: 'Generic Supplier', phone: null, email: null, warehouseId: null },
        { id: 'cus-generic', role: 'customer', name: 'Generic Customer', phone: null, email: null, warehouseId: null },
        {
          id: 'usr-admin',
          role: 'user',
          name: 'Admin',
          phone: null,
          email: 'admin@zemenstock.local',
          warehouseId: 'wh-store',
        },
      ],
      banks: [{ id: 'bank-main', name: 'Commercial Bank', accountNumber: '1000123456789' }],
      purchases: [],
      sales: [],
      transactions: [],
      transfers: [],
      expenseCategories: [],
      expenses: [],
    };
  }
}

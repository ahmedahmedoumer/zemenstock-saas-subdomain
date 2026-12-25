import { BadRequestException, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  And,
  Between,
  Equal,
  ILike,
  In,
  IsNull,
  Not,
  type DataSource,
  type EntityManager,
  type EntityTarget,
  type FindOperator,
  type FindOptionsOrder,
  type FindOptionsWhere,
} from 'typeorm';
import { assertWarehouse } from '../access/policy.js';
import { Bank } from '../banks/entities/bank.entity.js';
import { Person } from '../people/entities/person.entity.js';
import { Product } from '../products/entities/product.entity.js';
import { Transaction } from '../transactions/entities/transaction.entity.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import type { PaymentMethod, PaymentStatus, PersonRole, TransactionSource } from './enums.js';
import { payableAmount, resolveLineTax, taxTypeOf, tradeUnit, type TaxType } from './line-tax.js';
import { recordTime } from './clock.js';
import { dayRange, instantOnDay, madeBetween } from './dates.js';
import { dayOf, iso, round2 } from './money.js';
import { nextReference, takeReference } from './reference.js';
import { cashBank } from './cash-account.js';
import { payslipUrl, removePayslip } from './payslip.js';
import { currentActor } from './actor.js';
import { applyStock } from './stock.js';
import { optionalText } from './text.js';
import { StockReturn } from '../returns/entities/stock-return.entity.js';
import { chargesEnabled, saleAllowsNegative } from '../settings/commercial.js';
import { pageResult, resolvePagination, wantsPage } from './pagination.js';
import { asMap, contains } from './lookup.js';

const statuses = new Set<PaymentStatus>(['pending', 'partial', 'paid']);

export type TradeListQuery = {
  page?: number;
  limit?: number;
  /** Any part of the reference, or of the customer's or supplier's name. */
  search?: string;
  reference?: string;
  party?: string;
  partyId?: string;
  warehouse?: string;
  warehouseId?: string;
  status?: string;
  fulfillmentStatus?: string;
  /** Limits set by the caller's role. No value means no limit. */
  onlyWarehouses?: string[];
  onlyCreators?: string[];
  /** First and last day, both included. */
  from?: string;
  to?: string;
};

type PaymentLeg = {
  method: PaymentMethod;
  amount: number;
  bankId: string | null;
  payslipUrl: string | null;
};

export type TradeInput = {
  partyId?: string;
  warehouseId?: string;
  discount?: number;
  paymentStatus?: string;
  paymentMethod?: string | null;
  bankId?: string | null;
  payslipUrl?: string | null;
  paidAmount?: number;
  payments?: {
    paymentMethod?: string | null;
    amount?: number;
    bankId?: string | null;
    payslipUrl?: string | null;
  }[];
  fulfillmentStatus?: string;
  notes?: string | null;
  date?: string;
  lines?: {
    productId?: string;
    qty?: number;
    unitPrice?: number;
    discount?: number;
    unit?: string;
    tax?: number;
    taxType?: string;
  }[];
};

export type PaymentInput = {
  amount?: number;
  paymentMethod?: string | null;
  bankId?: string | null;
  payslipUrl?: string | null;
};

export type TradeLineView = {
  key: string;
  productId: string;
  productName: string;
  productCode: string;
  qty: number;
  unit: string;
  unitPrice: number;
  discount: number;
  tax: number;
  taxType: TaxType;
  lineTotal: number;
};

export type TradeView = {
  id: string;
  reference: string;
  partyId: string;
  partyName: string;
  warehouseId: string;
  warehouseName: string;
  lines: TradeLineView[];
  discount: number;
  subtotal: number;
  grandTotal: number;
  paidAmount: number;
  due: number;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod | null;
  bankId: string | null;
  bankName: string | null;
  fulfillmentStatus: string;
  notes: string | null;
  date: string;
  createdAt: string;
  createdById: string | null;
  /** True when at least one return exists against this sale/purchase. */
  returned: boolean;
};

type TradeRecord = {
  id: string;
  reference: string;
  partyId: string;
  warehouseId: string;
  discount: number;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod | null;
  bankId: string | null;
  paidAmount: number;
  fulfillmentStatus: string;
  notes: string | null;
  date: string | null;
  createdAt: Date;
  createdById: string | null;
};

type TradeLineRecord = {
  id: string;
  documentId: string;
  productId: string;
  qty: number;
  unitPrice: number;
  discount: number;
  unit: string | null;
  tax: number;
  taxType: string;
  sortOrder: number;
};

type StoredLine = {
  productId: string;
  qty: number;
  unitPrice: number;
  discount: number;
  unit: string;
  tax: number;
  taxType: TaxType;
};

type LoadedTrade = TradeRecord & { lines: StoredLine[] };

type Catalog = {
  people: Map<string, Person>;
  warehouses: Map<string, Warehouse>;
  banks: Map<string, Bank>;
  products: Map<string, Product>;
  returnedSourceIds: Set<string>;
};

/** Above this many ids, reading the whole list is cheaper than asking for each one. */
const NAMED_IDS = 400;

export class TradeEngine<D extends TradeRecord, L extends TradeLineRecord> {
  constructor(
    private readonly dataSource: DataSource,
    private readonly kind: TransactionSource & ('purchase' | 'sale'),
    private readonly documents: EntityTarget<D>,
    private readonly lines: EntityTarget<L>,
    private readonly prefix: string,
  ) {}

  list(query: TradeListQuery = {}) {
    return this.read(async (manager) => {
      const where = await this.where(manager, query);
      if (!where) return [];
      const documents = await manager.find(this.documents, {
        where,
        order: { createdAt: 'DESC' } as FindOptionsOrder<D>,
      });
      return this.views(manager, documents);
    });
  }

  /** Paged list for HTTP. Unpaged (no page/limit) stays a plain array for callers that need everything. */
  listPage(query: TradeListQuery = {}) {
    if (!wantsPage(query)) return this.list(query);
    return this.read(async (manager) => {
      const { page, limit, skip } = resolvePagination(query);
      const where = await this.where(manager, query);
      if (!where) return pageResult<TradeView>([], 0, page, limit);
      const [documents, total] = await manager.findAndCount(this.documents, {
        where,
        order: {
          createdAt: 'DESC',
          id: 'ASC',
        } as unknown as FindOptionsOrder<D>,
        skip,
        take: limit,
      });
      return pageResult(await this.views(manager, documents), total, page, limit);
    });
  }

  /** The list filters as database conditions, or null when nothing can match. */
  private async where(manager: EntityManager, query: TradeListQuery) {
    const where: Record<string, unknown> = {};
    const reference = query.reference?.trim();
    if (reference) where.reference = ILike(contains(reference));
    const party = query.party?.trim();
    if (query.partyId?.trim()) where.partyId = query.partyId.trim();
    else if (party) {
      const people = await manager.find(Person, {
        where: { role: this.role(), name: ILike(contains(party)) },
        select: { id: true },
      });
      if (!people.length) return null;
      where.partyId = In(people.map((person) => person.id));
    }
    let warehouses = query.onlyWarehouses;
    const warehouse = query.warehouse?.trim();
    const narrow = (ids: string[]) => {
      warehouses = warehouses ? warehouses.filter((id) => ids.includes(id)) : ids;
    };
    if (query.warehouseId?.trim()) narrow([query.warehouseId.trim()]);
    else if (warehouse) {
      const found = await manager.find(Warehouse, {
        where: { name: ILike(contains(warehouse)) },
        select: { id: true },
      });
      narrow(found.map((row) => row.id));
    }
    if (warehouses) {
      if (!warehouses.length) return null;
      where.warehouseId = In(warehouses);
    }
    if (query.onlyCreators) where.createdById = In(query.onlyCreators);
    if (query.status?.trim()) where.paymentStatus = query.status.trim();
    if (query.fulfillmentStatus?.trim()) where.fulfillmentStatus = query.fulfillmentStatus.trim();
    let either = [where];
    const words = query.search?.trim();
    if (words) {
      const people = await manager.find(Person, { where: { role: this.role(), name: ILike(contains(words)) }, select: { id: true } });
      const named = In(people.map((person) => person.id));
      // A filter on the same column still counts beside the words.
      either = [
        { ...where, reference: reference ? And(ILike(contains(reference)), ILike(contains(words))) : ILike(contains(words)) },
        { ...where, partyId: where.partyId ? And(typeof where.partyId === 'string' ? Equal(where.partyId) : (where.partyId as FindOperator<string>), named) : named },
      ];
    }
    const { from, to } = dayRange(query.from, query.to);
    if (from || to) {
      // The day on the document counts, which is not always the day it was typed in. Old ones have none.
      either = either.flatMap((one) => [
        { ...one, date: Between(from ?? '0001-01-01', to ?? '9999-12-31') },
        { ...one, date: IsNull(), createdAt: madeBetween(from, to) },
      ]);
    }
    return either as unknown as FindOptionsWhere<D>[];
  }

  some(ids: string[]) {
    return this.read(async (manager) =>
      this.views(manager, await manager.find(this.documents, { where: { id: In(ids) } as unknown as FindOptionsWhere<D> })),
    );
  }

  async one(id: string) {
    return this.read(async (manager) => {
      const document = await this.loadOne(manager, id);
      if (!document) throw new NotFoundException(this.missing());
      return this.toView(document, await this.catalog(manager, [document]));
    });
  }

  async nextReference() {
    return {
      reference: await nextReference(this.dataSource.manager, this.documents, this.prefix),
    };
  }

  async openDues(partyId: string) {
    const views = await this.unpaid([partyId]);
    return views.filter((document) => document.due > 0.001).sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  /** What each person still owes, or is owed. A paid document cannot add to it, so it is not read. */
  async dues(partyIds?: string[]) {
    const totals = new Map<string, number>();
    for (const document of await this.unpaid(partyIds)) {
      totals.set(document.partyId, round2((totals.get(document.partyId) ?? 0) + document.due));
    }
    return totals;
  }

  private unpaid(partyIds?: string[]) {
    return this.read(async (manager) => {
      const documents = await manager.find(this.documents, {
        where: {
          paymentStatus: Not('paid'),
          ...(partyIds ? { partyId: In(partyIds) } : {}),
        } as unknown as FindOptionsWhere<D>,
      });
      return this.views(manager, documents);
    });
  }

  create(body: TradeInput) {
    return this.dataSource.transaction(async (manager) => {
      const catalog = await this.catalogFor(manager, body);
      const role = this.role();
      const party = catalog.people.get(body.partyId ?? '');
      if (!party || party.role !== role) throw new BadRequestException(this.partyMessage());
      const warehouse = catalog.warehouses.get(body.warehouseId ?? '');
      if (!warehouse) throw new BadRequestException('Choose a warehouse');
      assertWarehouse(warehouse.id);
      const charges = await chargesEnabled(manager);
      const parsed = this.parseLines(body.lines, catalog.products, charges);
      const subtotal = netSubtotal(parsed);
      const discount = charges ? round2(Number(body.discount ?? 0)) : 0;
      if (!Number.isFinite(discount) || discount < 0) {
        throw new BadRequestException('Discount must be zero or greater');
      }
      if (discount > subtotal) throw new BadRequestException('Discount cannot be more than the total');
      const grandTotal = round2(subtotal - discount);
      const payment = await this.resolveLegs(manager, body, grandTotal, catalog.banks);
      const fulfillmentStatus = this.parseFulfillment(body.fulfillmentStatus);
      const notes = optionalText(body.notes);
      const now = recordTime();
      const date = this.parseDate(body.date, now);
      // Money taken with a sale entered later belongs to the day of the sale.
      const paidAt = date === dayOf(now) ? now : instantOnDay(date);
      const id = randomUUID();
      const reference = await takeReference(manager, this.documents, this.prefix);
      const allowNegative = this.kind === 'sale' && (await saleAllowsNegative(manager));
      if (this.movesStock(fulfillmentStatus))
        await applyStock(
          manager,
          warehouse.id,
          parsed,
          this.stockSign(),
          { kind: this.kind, id, reference },
          {
            allowNegative,
          },
        );
      await manager.save(this.documents, {
        id,
        reference,
        partyId: party.id,
        warehouseId: warehouse.id,
        discount,
        paymentStatus: payment.status,
        paymentMethod: payment.method,
        bankId: payment.bankId,
        paidAmount: payment.paidAmount,
        fulfillmentStatus,
        notes,
        date,
        createdAt: now,
        createdById: currentActor(),
      } as D);
      await this.replaceLines(manager, id, parsed);
      for (const leg of payment.legs) {
        await manager.save(Transaction, {
          id: randomUUID(),
          source: this.kind,
          sourceId: id,
          reference,
          partyName: party.name,
          method: leg.method,
          bankId: leg.bankId,
          payslipUrl: leg.payslipUrl,
          direction: this.moneyDirection(),
          amount: leg.amount,
          warehouseId: warehouse.id,
          createdById: currentActor(),
          createdAt: paidAt,
        });
      }
      return this.toView(
        {
          id,
          reference,
          partyId: party.id,
          warehouseId: warehouse.id,
          discount,
          paymentStatus: payment.status,
          paymentMethod: payment.method,
          bankId: payment.bankId,
          paidAmount: payment.paidAmount,
          fulfillmentStatus,
          notes,
          date,
          createdAt: now,
          createdById: currentActor(),
          lines: parsed,
        },
        catalog,
      );
    });
  }

  update(id: string, body: TradeInput) {
    return this.dataSource.transaction(async (manager) => {
      const role = this.role();
      const current = await this.loadOne(manager, id, true);
      if (!current) throw new NotFoundException(this.missing());
      const catalog = await this.catalogFor(manager, body, id);
      const party = catalog.people.get(body.partyId ?? '');
      if (!party || party.role !== role) throw new BadRequestException(this.partyMessage());
      const warehouse = catalog.warehouses.get(body.warehouseId ?? '');
      if (!warehouse) throw new BadRequestException('Choose a warehouse');
      assertWarehouse(warehouse.id);
      const charges = await chargesEnabled(manager);
      const parsed = this.parseLines(body.lines, catalog.products, charges);
      const subtotal = netSubtotal(parsed);
      const discount = charges ? round2(Number(body.discount ?? 0)) : 0;
      if (!Number.isFinite(discount) || discount < 0) {
        throw new BadRequestException('Discount must be zero or greater');
      }
      if (discount > subtotal) throw new BadRequestException('Discount cannot be more than the total');
      const grandTotal = round2(subtotal - discount);
      if (current.paidAmount - grandTotal > 0.001) {
        throw new BadRequestException('The new total is less than the amount already paid');
      }
      const fulfillmentStatus = this.parseFulfillment(body.fulfillmentStatus);
      const notes = optionalText(body.notes);
      const date = this.parseDate(body.date, current.createdAt);
      const wasStocked = this.movesStock(current.fulfillmentStatus);
      const nowStocked = this.movesStock(fulfillmentStatus);
      if (wasStocked && !nowStocked) {
        const returned = await manager.findOne(StockReturn, {
          where: { kind: this.kind, sourceId: id },
        });
        if (returned) {
          throw new BadRequestException(
            this.kind === 'sale'
              ? 'This sale has a return. Delete the return before changing it away from completed.'
              : 'This purchase has a return. Delete the return before changing it away from received.',
          );
        }
      }
      const undo = (this.stockSign() * -1) as 1 | -1;
      const allowNegative = this.kind === 'sale' && (await saleAllowsNegative(manager));
      const source = { kind: this.kind, id, reference: current.reference };
      if (wasStocked) await applyStock(manager, current.warehouseId, current.lines, undo, { ...source, undo: true });
      if (nowStocked)
        await applyStock(manager, warehouse.id, parsed, this.stockSign(), source, {
          allowNegative,
        });
      const paymentStatus: PaymentStatus =
        current.paidAmount <= 0 ? 'pending' : current.paidAmount + 0.001 >= grandTotal ? 'paid' : 'partial';
      await manager.update(
        this.documents,
        { id } as FindOptionsWhere<D>,
        {
          partyId: party.id,
          warehouseId: warehouse.id,
          discount,
          paymentStatus,
          fulfillmentStatus,
          notes,
          date,
        } as never,
      );
      await this.replaceLines(manager, id, parsed);
      return this.toView(
        {
          ...current,
          partyId: party.id,
          warehouseId: warehouse.id,
          discount,
          paymentStatus,
          fulfillmentStatus,
          notes,
          date,
          lines: parsed,
        },
        catalog,
      );
    });
  }

  remove(id: string) {
    return this.dataSource.transaction(async (manager) => {
      const document = await this.loadOne(manager, id, true);
      if (!document) throw new NotFoundException(this.missing());
      const undo = (this.stockSign() * -1) as 1 | -1;
      if (this.movesStock(document.fulfillmentStatus))
        await applyStock(manager, document.warehouseId, document.lines, undo, {
          kind: this.kind,
          id,
          reference: document.reference,
          undo: true,
        });
      const payments = await manager.find(Transaction, {
        where: { source: this.kind, sourceId: id },
      });
      await manager.delete(this.lines, {
        documentId: id,
      } as FindOptionsWhere<L>);
      await manager.delete(this.documents, { id } as FindOptionsWhere<D>);
      await manager.delete(Transaction, { source: this.kind, sourceId: id });
      payments.forEach((payment) => removePayslip(payment.payslipUrl));
      return { deleted: true };
    });
  }

  payments(id: string) {
    return this.read(async (manager) => {
      const exists = await manager.findOne(this.documents, {
        where: { id } as FindOptionsWhere<D>,
      });
      if (!exists) throw new NotFoundException(this.missing());
      const transactions = await manager.find(Transaction, {
        where: { source: this.kind, sourceId: id },
        order: { createdAt: 'ASC' },
      });
      const banks = asMap(await manager.find(Bank));
      return transactions.map((transaction) => this.txView(transaction, banks));
    });
  }

  addPayment(id: string, body: PaymentInput) {
    return this.dataSource.transaction(async (manager) => {
      const document = await this.loadOne(manager, id, true);
      if (!document) throw new NotFoundException(this.missing());
      const catalog = await this.catalog(manager, [document]);
      const view = this.toView(document, catalog);
      if (view.due <= 0.001) throw new BadRequestException('This document is already paid');
      const method = body.paymentMethod;
      if (method !== 'cash' && method !== 'bank') throw new BadRequestException('Choose a payment method');
      let bankId: string | null = null;
      if (method === 'bank') {
        const bank = catalog.banks.get(body.bankId ?? '');
        if (!bank || bank.kind === 'cash') {
          throw new BadRequestException('Choose a bank');
        }
        bankId = body.bankId ?? null;
      } else {
        bankId = (await cashBank(manager)).id;
      }
      const amount = round2(Number(body.amount));
      if (!Number.isFinite(amount) || amount <= 0 || amount - view.due > 0.001) {
        throw new BadRequestException('Payment must be more than zero and no more than the amount due');
      }
      const slip = method === 'bank' ? payslipUrl(body.payslipUrl) : null;
      const paidAmount = round2(document.paidAmount + amount);
      const paymentStatus: PaymentStatus = paidAmount + 0.001 >= view.grandTotal ? 'paid' : 'partial';
      await manager.update(
        this.documents,
        { id } as FindOptionsWhere<D>,
        {
          paidAmount,
          paymentStatus,
          paymentMethod: method,
          bankId,
        } as never,
      );
      const party = catalog.people.get(document.partyId);
      await manager.save(Transaction, {
        id: randomUUID(),
        source: this.kind,
        sourceId: document.id,
        reference: document.reference,
        partyName: party?.name ?? view.partyName,
        method,
        bankId,
        payslipUrl: slip,
        direction: this.moneyDirection(),
        amount,
        warehouseId: document.warehouseId,
        createdById: document.createdById,
        createdAt: recordTime(),
      });
      return this.toView(
        {
          ...document,
          paidAmount,
          paymentStatus,
          paymentMethod: method,
          bankId,
        },
        catalog,
      );
    });
  }

  paymentList() {
    return this.read(async (manager) => {
      const [documents, transactions, bankRows] = await Promise.all([
        manager.find(this.documents),
        manager.find(Transaction, { where: { source: this.kind } }),
        manager.find(Bank),
      ]);
      const views = asMap(await this.views(manager, documents));
      const banks = asMap(bankRows);
      return transactions
        .map((transaction) => {
          const view = views.get(transaction.sourceId) ?? null;
          return {
            ...this.txView(transaction, banks),
            partyId: view?.partyId ?? null,
            warehouseId: view?.warehouseId ?? null,
            createdById: view?.createdById ?? null,
            documentStatus: view?.paymentStatus ?? null,
            documentGrandTotal: view?.grandTotal ?? null,
            documentPaid: view?.paidAmount ?? null,
            documentDue: view?.due ?? null,
          };
        })
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    });
  }

  /** Reads need no transaction. Each statement sees committed rows either way. */
  private read<T>(work: (manager: EntityManager) => Promise<T>) {
    return work(this.dataSource.manager);
  }

  /** The names the given documents need, and no others. */
  private catalog(manager: EntityManager, documents: LoadedTrade[]) {
    return this.lookups(manager, {
      people: documents.map((document) => document.partyId),
      products: documents.flatMap((document) => document.lines.map((line) => line.productId)),
      documents: documents.map((document) => document.id),
    });
  }

  private catalogFor(manager: EntityManager, body: TradeInput, id?: string) {
    const lines = Array.isArray(body.lines) ? body.lines : [];
    return this.lookups(manager, {
      people: body.partyId ? [body.partyId] : [],
      products: lines.flatMap((line) => (line?.productId ? [line.productId] : [])),
      documents: id ? [id] : [],
    });
  }

  private async lookups(manager: EntityManager, ids: { people: string[]; products: string[]; documents: string[] }): Promise<Catalog> {
    const only = (values: string[]) => {
      const list = [...new Set(values)];
      return list.length > NAMED_IDS ? Not(IsNull()) : In(list);
    };
    const returnKind = this.kind === 'sale' ? 'sale' : 'purchase';
    const [people, warehouses, banks, products, returns] = await Promise.all([
      manager.find(Person, { where: { id: only(ids.people) } }),
      manager.find(Warehouse),
      manager.find(Bank),
      manager.find(Product, { where: { id: only(ids.products) } }),
      manager.find(StockReturn, {
        where: { kind: returnKind, sourceId: only(ids.documents) },
        select: { id: true, sourceId: true },
      }),
    ]);
    return {
      people: asMap(people),
      warehouses: asMap(warehouses),
      banks: asMap(banks),
      products: asMap(products),
      returnedSourceIds: new Set(returns.map((row) => row.sourceId)),
    };
  }

  private async views(manager: EntityManager, documents: D[]) {
    if (!documents.length) return [];
    const loaded = await this.attach(manager, documents);
    const catalog = await this.catalog(manager, loaded);
    return loaded.map((document) => this.toView(document, catalog));
  }

  /** `lock` keeps a second change to the same document waiting until this one is saved. */
  private async loadOne(manager: EntityManager, id: string, lock = false) {
    const document = await manager.findOne(this.documents, {
      where: { id } as FindOptionsWhere<D>,
      ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
    if (!document) return null;
    const [loaded] = await this.attach(manager, [document]);
    return loaded;
  }

  private async attach(manager: EntityManager, documents: D[]): Promise<LoadedTrade[]> {
    if (!documents.length) return [];
    const ids = documents.map((document) => document.id);
    const lines: L[] = [];
    for (let start = 0; start < ids.length; start += 2000) {
      lines.push(
        ...(await manager.find(this.lines, {
          where: {
            documentId: In(ids.slice(start, start + 2000)),
          } as unknown as FindOptionsWhere<L>,
          order: { sortOrder: 'ASC' } as FindOptionsOrder<L>,
        })),
      );
    }
    const grouped = new Map<string, StoredLine[]>();
    for (const line of lines) {
      const list = grouped.get(line.documentId) ?? [];
      list.push({
        productId: line.productId,
        qty: Number(line.qty),
        unitPrice: Number(line.unitPrice),
        discount: Number(line.discount ?? 0),
        unit: line.unit ?? '',
        tax: Number(line.tax ?? 0),
        taxType: taxTypeOf(line.taxType),
      });
      grouped.set(line.documentId, list);
    }
    return documents.map((document) => ({
      id: document.id,
      reference: document.reference,
      partyId: document.partyId,
      warehouseId: document.warehouseId,
      discount: Number(document.discount),
      paymentStatus: document.paymentStatus,
      paymentMethod: document.paymentMethod,
      bankId: document.bankId,
      paidAmount: Number(document.paidAmount),
      fulfillmentStatus: document.fulfillmentStatus || this.defaultFulfillment(),
      notes: document.notes ?? null,
      date: document.date ?? null,
      createdAt: document.createdAt,
      createdById: document.createdById ?? null,
      lines: grouped.get(document.id) ?? [],
    }));
  }

  private async replaceLines(manager: EntityManager, documentId: string, lines: StoredLine[]) {
    await manager.delete(this.lines, { documentId } as FindOptionsWhere<L>);
    if (!lines.length) return;
    await manager
      .createQueryBuilder()
      .insert()
      .into(this.lines)
      .values(
        lines.map((line, index) => ({
          id: randomUUID(),
          documentId,
          productId: line.productId,
          qty: line.qty,
          unitPrice: line.unitPrice,
          discount: line.discount,
          unit: line.unit,
          tax: line.tax,
          taxType: line.taxType,
          sortOrder: index,
        })) as never,
      )
      .execute();
  }

  private toView(document: LoadedTrade, data: Catalog): TradeView {
    const lines = document.lines.map((line, index) => {
      const product = data.products.get(line.productId);
      const gross = round2(line.qty * line.unitPrice);
      const lineDiscount = Math.min(Math.max(line.discount, 0), gross);
      const net = round2(gross - lineDiscount);
      const taxType = taxTypeOf(line.taxType);
      const lineTotal = payableAmount(net, line.tax, taxType);
      return {
        productId: line.productId,
        qty: line.qty,
        unit: line.unit || tradeUnit(this.kind, product ?? { unit: '' }),
        unitPrice: line.unitPrice,
        discount: lineDiscount,
        tax: round2(Math.max(line.tax, 0)),
        taxType,
        key: `${line.productId}-${index}`,
        productName: product?.name ?? 'Deleted product',
        productCode: product?.code ?? '—',
        lineTotal,
      };
    });
    const subtotal = round2(lines.reduce((sum, line) => sum + line.lineTotal, 0));
    const grandTotal = round2(subtotal - document.discount);
    const found = data.people.get(document.partyId);
    const party = found?.role === this.role() ? found : undefined;
    return {
      id: document.id,
      reference: document.reference,
      partyId: document.partyId,
      partyName: party?.name ?? 'Unknown',
      warehouseId: document.warehouseId,
      warehouseName: data.warehouses.get(document.warehouseId)?.name ?? 'Unknown',
      bankId: document.bankId,
      bankName: data.banks.get(document.bankId ?? '')?.name ?? null,
      lines,
      discount: document.discount,
      subtotal,
      grandTotal,
      paidAmount: document.paidAmount,
      due: round2(grandTotal - document.paidAmount),
      paymentStatus: document.paymentStatus,
      paymentMethod: document.paymentMethod,
      fulfillmentStatus: document.fulfillmentStatus || this.defaultFulfillment(),
      notes: document.notes ?? null,
      date: document.date || dayOf(document.createdAt),
      createdAt: iso(document.createdAt),
      createdById: document.createdById ?? null,
      returned: data.returnedSourceIds.has(document.id),
    };
  }

  private txView(transaction: Transaction, banks: Map<string, Bank>) {
    return {
      id: transaction.id,
      source: transaction.source,
      sourceId: transaction.sourceId,
      reference: transaction.reference,
      partyName: transaction.partyName,
      method: transaction.method,
      bankId: transaction.bankId,
      bankName: banks.get(transaction.bankId ?? '')?.name ?? null,
      payslipUrl: transaction.payslipUrl,
      direction: transaction.direction,
      amount: Number(transaction.amount),
      warehouseId: transaction.warehouseId,
      createdById: transaction.createdById,
      createdAt: iso(transaction.createdAt),
    };
  }

  private parseLines(input: TradeInput['lines'], products: Map<string, Product>, charges = true): StoredLine[] {
    if (!Array.isArray(input) || input.length === 0) {
      throw new BadRequestException('Add at least one product');
    }
    const lines: StoredLine[] = [];
    for (const line of input) {
      const product = products.get(line.productId ?? '');
      if (!product) throw new BadRequestException('Choose a product');
      const qty = Number(line.qty);
      const unitPrice = Number(line.unitPrice);
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new BadRequestException(`Quantity for ${product.name} must be greater than zero`);
      }
      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        throw new BadRequestException(`Price for ${product.name} must be zero or greater`);
      }
      const rawDiscount = charges ? Number(line.discount ?? 0) : 0;
      const gross = round2(round2(qty) * round2(unitPrice));
      if (!Number.isFinite(rawDiscount) || rawDiscount < 0) {
        throw new BadRequestException(`Discount for ${product.name} must be zero or greater`);
      }
      if (rawDiscount > gross) {
        throw new BadRequestException(`Discount for ${product.name} cannot be more than the line total`);
      }
      const priced = charges
        ? resolveLineTax({
            qty: round2(qty),
            unitPrice: round2(unitPrice),
            discount: rawDiscount,
            suppliedTax: line.tax,
            suppliedType: line.taxType,
            productRate: Number(product.orderTax ?? 0),
            productType: product.taxType,
          })
        : resolveLineTax({
            qty: round2(qty),
            unitPrice: round2(unitPrice),
            discount: 0,
            suppliedTax: 0,
            suppliedType: 'exclusive',
            productRate: 0,
            productType: 'exclusive',
          });
      if (!Number.isFinite(priced.tax) || priced.tax < 0) {
        throw new BadRequestException(`Tax for ${product.name} must be zero or greater`);
      }
      lines.push({
        productId: product.id,
        qty: round2(qty),
        unitPrice: round2(unitPrice),
        discount: priced.discount,
        unit: tradeUnit(this.kind, product, line.unit),
        tax: priced.tax,
        taxType: priced.taxType,
      });
    }
    return lines;
  }

  private async resolveLegs(manager: EntityManager, body: TradeInput, grandTotal: number, banks: Map<string, Bank>) {
    const status = body.paymentStatus;
    if (!status || !statuses.has(status as PaymentStatus)) {
      throw new BadRequestException('Choose a payment status');
    }
    const paymentStatus = status as PaymentStatus;
    if (paymentStatus === 'pending') {
      return {
        status: paymentStatus,
        method: null as PaymentMethod | null,
        bankId: null as string | null,
        paidAmount: 0,
        legs: [] as PaymentLeg[],
      };
    }
    const raw =
      Array.isArray(body.payments) && body.payments.length > 0
        ? body.payments
        : [
            {
              paymentMethod: body.paymentMethod,
              amount: paymentStatus === 'paid' ? grandTotal : body.paidAmount,
              bankId: body.bankId,
              payslipUrl: body.payslipUrl,
            },
          ];
    const cash = await cashBank(manager);
    const legs: PaymentLeg[] = [];
    for (const item of raw) {
      const method = item.paymentMethod;
      if (method !== 'cash' && method !== 'bank') throw new BadRequestException('Choose a payment method');
      const amount = round2(Number(item.amount));
      if (!Number.isFinite(amount) || amount <= 0) throw new BadRequestException('Each payment must be more than zero');
      let bankId: string | null = null;
      if (method === 'cash') bankId = cash.id;
      else {
        const bank = banks.get(item.bankId ?? '');
        if (!bank || bank.kind === 'cash') throw new BadRequestException('Choose a bank');
        bankId = bank.id;
      }
      legs.push({
        method,
        amount,
        bankId,
        payslipUrl: method === 'bank' ? payslipUrl(item.payslipUrl) : null,
      });
    }
    const paidAmount = round2(legs.reduce((sum, leg) => sum + leg.amount, 0));
    if (paymentStatus === 'paid' && Math.abs(paidAmount - grandTotal) > 0.001) {
      throw new BadRequestException('Paid payments must add up to the total');
    }
    if (paymentStatus === 'partial' && (paidAmount <= 0 || paidAmount + 0.001 >= grandTotal)) {
      throw new BadRequestException('Partial payments must add up to more than zero and less than the total');
    }
    const distinct = new Set(legs.map((leg) => leg.method));
    return {
      status: paymentStatus,
      method: distinct.size === 1 ? legs[0].method : null,
      bankId: legs.length === 1 ? legs[0].bankId : null,
      paidAmount,
      legs,
    };
  }

  private role(): PersonRole {
    return this.kind === 'purchase' ? 'supplier' : 'customer';
  }

  private parseDate(value: string | undefined, fallback: Date) {
    const raw = value?.trim();
    if (!raw) return dayOf(fallback);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw new BadRequestException('Choose a date');
    return raw;
  }

  private defaultFulfillment() {
    return this.kind === 'sale' ? 'completed' : 'received';
  }

  private parseFulfillment(value: string | undefined) {
    const allowed = this.kind === 'sale' ? ['pending', 'ordered', 'completed', 'delivered'] : ['pending', 'ordered', 'received'];
    const status = value?.trim() || this.defaultFulfillment();
    if (!allowed.includes(status)) throw new BadRequestException('Choose a status');
    return status;
  }

  private movesStock(status: string | null | undefined) {
    const value = status || this.defaultFulfillment();
    return this.kind === 'sale' ? value === 'completed' || value === 'delivered' : value === 'received';
  }

  private stockSign(): 1 | -1 {
    return this.kind === 'purchase' ? 1 : -1;
  }

  private moneyDirection(): 'in' | 'out' {
    return this.kind === 'purchase' ? 'out' : 'in';
  }

  private missing() {
    return this.kind === 'purchase' ? 'Purchase not found' : 'Sale not found';
  }

  private partyMessage() {
    return this.kind === 'purchase' ? 'Choose a supplier' : 'Choose a customer';
  }
}

function netSubtotal(lines: StoredLine[]) {
  return round2(
    lines.reduce((sum, line) => sum + payableAmount(round2(line.qty * line.unitPrice - line.discount), line.tax, line.taxType), 0),
  );
}

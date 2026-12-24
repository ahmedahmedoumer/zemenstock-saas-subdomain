import { BadRequestException, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  In,
  type DataSource,
  type EntityManager,
  type EntityTarget,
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
import { iso, round2 } from './money.js';
import { nextReference } from './reference.js';
import { cashBank } from './cash-account.js';
import { payslipUrl, removePayslip } from './payslip.js';
import { currentActor } from './actor.js';
import { applyStock } from './stock.js';
import { optionalText } from './text.js';
import { StockReturn } from '../returns/entities/stock-return.entity.js';
import { chargesEnabled, saleAllowsNegative } from '../settings/commercial.js';
import { pageResult, resolvePagination, wantsPage } from './pagination.js';

const statuses = new Set<PaymentStatus>(['pending', 'partial', 'paid']);

export type TradeListQuery = {
  page?: number;
  limit?: number;
  reference?: string;
  party?: string;
  partyId?: string;
  warehouse?: string;
  warehouseId?: string;
  status?: string;
  fulfillmentStatus?: string;
};

type PaymentLeg = { method: PaymentMethod; amount: number; bankId: string | null; payslipUrl: string | null };

export type TradeInput = {
  partyId?: string;
  warehouseId?: string;
  discount?: number;
  paymentStatus?: string;
  paymentMethod?: string | null;
  bankId?: string | null;
  payslipUrl?: string | null;
  paidAmount?: number;
  payments?: { paymentMethod?: string | null; amount?: number; bankId?: string | null; payslipUrl?: string | null }[];
  fulfillmentStatus?: string;
  notes?: string | null;
  date?: string;
  lines?: { productId?: string; qty?: number; unitPrice?: number; discount?: number; unit?: string; tax?: number; taxType?: string }[];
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

type StoredLine = { productId: string; qty: number; unitPrice: number; discount: number; unit: string; tax: number; taxType: TaxType };

type LoadedTrade = TradeRecord & { lines: StoredLine[] };

type Catalog = {
  people: Person[];
  warehouses: Warehouse[];
  banks: Bank[];
  products: Product[];
  returnedSourceIds: Set<string>;
};

export class TradeEngine<D extends TradeRecord, L extends TradeLineRecord> {
  constructor(
    private readonly dataSource: DataSource,
    private readonly kind: TransactionSource & ('purchase' | 'sale'),
    private readonly documents: EntityTarget<D>,
    private readonly lines: EntityTarget<L>,
    private readonly prefix: string,
  ) {}

  list() {
    return this.read((manager, catalog) => this.views(manager, catalog));
  }

  /** Paged list for HTTP. Unpaged (no page/limit) stays a plain array for callers that need everything. */
  listPage(query: TradeListQuery = {}) {
    const text = Boolean(
      query.reference?.trim() ||
        query.party?.trim() ||
        query.partyId?.trim() ||
        query.warehouse?.trim() ||
        query.warehouseId?.trim(),
    );
    const statusOnly = Boolean(query.status?.trim() || query.fulfillmentStatus?.trim());
    if (!wantsPage(query) && !text && !statusOnly) return this.list();

    if (text || !wantsPage(query)) {
      return this.read(async (manager, catalog) => {
        const filtered = this.applyListFilters(await this.views(manager, catalog), query);
        if (!wantsPage(query)) return filtered;
        const { page, limit, skip } = resolvePagination(query);
        return pageResult(filtered.slice(skip, skip + limit), filtered.length, page, limit);
      });
    }

    return this.read(async (manager, catalog) => {
      const { page, limit, skip } = resolvePagination(query);
      const where: FindOptionsWhere<D> = {};
      if (query.fulfillmentStatus?.trim()) {
        (where as { fulfillmentStatus?: string }).fulfillmentStatus = query.fulfillmentStatus.trim();
      }
      if (query.status?.trim()) {
        (where as { paymentStatus?: string }).paymentStatus = query.status.trim();
      }
      const [documents, total] = await manager.findAndCount(this.documents, {
        where,
        order: { createdAt: 'DESC' } as FindOptionsOrder<D>,
        skip,
        take: limit,
      });
      const loaded = await this.attach(manager, documents);
      return pageResult(
        loaded.map((document) => this.toView(document, catalog)),
        total,
        page,
        limit,
      );
    });
  }

  private applyListFilters(views: TradeView[], query: TradeListQuery) {
    let filtered = views;
    const reference = query.reference?.trim().toLowerCase();
    const party = query.party?.trim().toLowerCase();
    const partyId = query.partyId?.trim();
    const warehouse = query.warehouse?.trim().toLowerCase();
    const warehouseId = query.warehouseId?.trim();
    const status = query.status?.trim();
    const fulfillment = query.fulfillmentStatus?.trim();
    if (reference) filtered = filtered.filter((row) => row.reference.toLowerCase().includes(reference));
    if (partyId) filtered = filtered.filter((row) => row.partyId === partyId);
    else if (party) filtered = filtered.filter((row) => row.partyName.toLowerCase().includes(party));
    if (warehouseId) filtered = filtered.filter((row) => row.warehouseId === warehouseId);
    else if (warehouse) filtered = filtered.filter((row) => row.warehouseName.toLowerCase().includes(warehouse));
    if (status) filtered = filtered.filter((row) => row.paymentStatus === status);
    if (fulfillment) filtered = filtered.filter((row) => row.fulfillmentStatus === fulfillment);
    return filtered;
  }

  async one(id: string) {
    return this.read(async (manager, catalog) => {
      const document = await this.loadOne(manager, id);
      if (!document) throw new NotFoundException(this.missing());
      return this.toView(document, catalog);
    });
  }

  async nextReference() {
    const documents = await this.dataSource.getRepository(this.documents).find();
    return { reference: nextReference(documents, this.prefix) };
  }

  openDues(partyId: string) {
    return this.read(async (manager, catalog) => {
      const views = await this.views(manager, catalog);
      return views
        .filter((document) => document.partyId === partyId && document.due > 0.001)
        .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
    });
  }

  create(body: TradeInput) {
    return this.dataSource.transaction(async (manager) => {
      const catalog = await this.catalog(manager);
      const role = this.role();
      const party = catalog.people.find((person) => person.id === body.partyId && person.role === role);
      if (!party) throw new BadRequestException(this.partyMessage());
      const warehouse = catalog.warehouses.find((item) => item.id === body.warehouseId);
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
      const existing = await manager.find(this.documents);
      const now = new Date();
      const date = this.parseDate(body.date, now);
      const id = randomUUID();
      const reference = nextReference(existing, this.prefix);
      const allowNegative = this.kind === 'sale' && (await saleAllowsNegative(manager));
      if (this.movesStock(fulfillmentStatus)) await applyStock(manager, warehouse.id, parsed, this.stockSign(), { allowNegative });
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
          createdAt: now,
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
      const catalog = await this.catalog(manager);
      const role = this.role();
      const current = await this.loadOne(manager, id);
      if (!current) throw new NotFoundException(this.missing());
      const party = catalog.people.find((person) => person.id === body.partyId && person.role === role);
      if (!party) throw new BadRequestException(this.partyMessage());
      const warehouse = catalog.warehouses.find((item) => item.id === body.warehouseId);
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
        const returned = await manager.findOne(StockReturn, { where: { kind: this.kind, sourceId: id } });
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
      if (wasStocked) await applyStock(manager, current.warehouseId, current.lines, undo);
      if (nowStocked) await applyStock(manager, warehouse.id, parsed, this.stockSign(), { allowNegative });
      const paymentStatus: PaymentStatus =
        current.paidAmount <= 0 ? 'pending' : current.paidAmount + 0.001 >= grandTotal ? 'paid' : 'partial';
      await manager.update(this.documents, { id } as FindOptionsWhere<D>, {
        partyId: party.id,
        warehouseId: warehouse.id,
        discount,
        paymentStatus,
        fulfillmentStatus,
        notes,
        date,
      } as never);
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
      const document = await this.loadOne(manager, id);
      if (!document) throw new NotFoundException(this.missing());
      const undo = (this.stockSign() * -1) as 1 | -1;
      if (this.movesStock(document.fulfillmentStatus)) await applyStock(manager, document.warehouseId, document.lines, undo);
      const payments = await manager.find(Transaction, { where: { source: this.kind, sourceId: id } });
      await manager.delete(this.lines, { documentId: id } as FindOptionsWhere<L>);
      await manager.delete(this.documents, { id } as FindOptionsWhere<D>);
      await manager.delete(Transaction, { source: this.kind, sourceId: id });
      payments.forEach((payment) => removePayslip(payment.payslipUrl));
      return { deleted: true };
    });
  }

  payments(id: string) {
    return this.read(async (manager, catalog) => {
      const exists = await manager.findOne(this.documents, { where: { id } as FindOptionsWhere<D> });
      if (!exists) throw new NotFoundException(this.missing());
      const transactions = await manager.find(Transaction, {
        where: { source: this.kind, sourceId: id },
        order: { createdAt: 'ASC' },
      });
      return transactions.map((transaction) => this.txView(transaction, catalog));
    });
  }

  addPayment(id: string, body: PaymentInput) {
    return this.dataSource.transaction(async (manager) => {
      const catalog = await this.catalog(manager);
      const document = await this.loadOne(manager, id);
      if (!document) throw new NotFoundException(this.missing());
      const view = this.toView(document, catalog);
      if (view.due <= 0.001) throw new BadRequestException('This document is already paid');
      const method = body.paymentMethod;
      if (method !== 'cash' && method !== 'bank') throw new BadRequestException('Choose a payment method');
      let bankId: string | null = null;
      if (method === 'bank') {
        if (!catalog.banks.some((bank) => bank.id === body.bankId && bank.kind !== 'cash')) {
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
      await manager.update(this.documents, { id } as FindOptionsWhere<D>, {
        paidAmount,
        paymentStatus,
        paymentMethod: method,
        bankId,
      } as never);
      const party = catalog.people.find((person) => person.id === document.partyId);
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
        createdAt: new Date(),
      });
      return this.toView({ ...document, paidAmount, paymentStatus, paymentMethod: method, bankId }, catalog);
    });
  }

  paymentList() {
    return this.read(async (manager, catalog) => {
      const views = new Map((await this.views(manager, catalog)).map((document) => [document.id, document]));
      const transactions = await manager.find(Transaction, { where: { source: this.kind } });
      return transactions
        .map((transaction) => {
          const view = views.get(transaction.sourceId) ?? null;
          return {
            ...this.txView(transaction, catalog),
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

  private async read<T>(work: (manager: EntityManager, catalog: Catalog) => Promise<T>) {
    return this.dataSource.transaction(async (manager) => work(manager, await this.catalog(manager)));
  }

  private async catalog(manager: EntityManager): Promise<Catalog> {
    const returnKind = this.kind === 'sale' ? 'sale' : 'purchase';
    const [people, warehouses, banks, products, returns] = await Promise.all([
      manager.find(Person),
      manager.find(Warehouse),
      manager.find(Bank),
      manager.find(Product),
      manager.find(StockReturn, { where: { kind: returnKind }, select: { id: true, sourceId: true } }),
    ]);
    return {
      people,
      warehouses,
      banks,
      products,
      returnedSourceIds: new Set(returns.map((row) => row.sourceId)),
    };
  }

  private async views(manager: EntityManager, catalog: Catalog) {
    const documents = await this.loadAll(manager);
    return documents.map((document) => this.toView(document, catalog));
  }

  private async loadAll(manager: EntityManager) {
    const documents = await manager.find(this.documents, {
      order: { createdAt: 'DESC' } as FindOptionsOrder<D>,
    });
    return this.attach(manager, documents);
  }

  private async loadOne(manager: EntityManager, id: string) {
    const document = await manager.findOne(this.documents, { where: { id } as FindOptionsWhere<D> });
    if (!document) return null;
    const [loaded] = await this.attach(manager, [document]);
    return loaded;
  }

  private async attach(manager: EntityManager, documents: D[]): Promise<LoadedTrade[]> {
    if (!documents.length) return [];
    const ids = documents.map((document) => document.id);
    const lines = await manager.find(this.lines, {
      where: { documentId: In(ids) } as unknown as FindOptionsWhere<L>,
      order: { sortOrder: 'ASC' } as FindOptionsOrder<L>,
    });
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
      const product = data.products.find((item) => item.id === line.productId);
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
    const party = data.people.find((person) => person.id === document.partyId && person.role === this.role());
    return {
      id: document.id,
      reference: document.reference,
      partyId: document.partyId,
      partyName: party?.name ?? 'Unknown',
      warehouseId: document.warehouseId,
      warehouseName: data.warehouses.find((warehouse) => warehouse.id === document.warehouseId)?.name ?? 'Unknown',
      bankId: document.bankId,
      bankName: data.banks.find((bank) => bank.id === document.bankId)?.name ?? null,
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
      date: document.date || iso(document.createdAt).slice(0, 10),
      createdAt: iso(document.createdAt),
      createdById: document.createdById ?? null,
      returned: data.returnedSourceIds.has(document.id),
    };
  }

  private txView(transaction: Transaction, catalog: Catalog) {
    return {
      id: transaction.id,
      source: transaction.source,
      sourceId: transaction.sourceId,
      reference: transaction.reference,
      partyName: transaction.partyName,
      method: transaction.method,
      bankId: transaction.bankId,
      bankName: catalog.banks.find((bank) => bank.id === transaction.bankId)?.name ?? null,
      payslipUrl: transaction.payslipUrl,
      direction: transaction.direction,
      amount: Number(transaction.amount),
      warehouseId: transaction.warehouseId,
      createdById: transaction.createdById,
      createdAt: iso(transaction.createdAt),
    };
  }

  private parseLines(input: TradeInput['lines'], products: Product[], charges = true): StoredLine[] {
    if (!Array.isArray(input) || input.length === 0) {
      throw new BadRequestException('Add at least one product');
    }
    const lines: StoredLine[] = [];
    for (const line of input) {
      const product = products.find((item) => item.id === line.productId);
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

  private async resolveLegs(manager: EntityManager, body: TradeInput, grandTotal: number, banks: Bank[]) {
    const status = body.paymentStatus;
    if (!status || !statuses.has(status as PaymentStatus)) {
      throw new BadRequestException('Choose a payment status');
    }
    const paymentStatus = status as PaymentStatus;
    if (paymentStatus === 'pending') {
      return { status: paymentStatus, method: null as PaymentMethod | null, bankId: null as string | null, paidAmount: 0, legs: [] as PaymentLeg[] };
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
        const bank = banks.find((row) => row.id === item.bankId && row.kind !== 'cash');
        if (!bank) throw new BadRequestException('Choose a bank');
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
    if (!raw) return iso(fallback).slice(0, 10);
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
  return round2(lines.reduce((sum, line) => sum + payableAmount(round2(line.qty * line.unitPrice - line.discount), line.tax, line.taxType), 0));
}

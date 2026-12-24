import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, type EntityManager, type FindOptionsWhere, In, Not, Repository } from 'typeorm';
import { assertWarehouse } from '../access/policy.js';
import { Bank } from '../banks/entities/bank.entity.js';
import type { PaymentMethod, PaymentStatus } from '../common/enums.js';
import { payableAmount, taxTypeOf } from '../common/line-tax.js';
import { iso, round2 } from '../common/money.js';
import { asMap, groupBy } from '../common/lookup.js';
import { holdLock, takeReference } from '../common/reference.js';
import { cashBank } from '../common/cash-account.js';
import { payslipUrl, removePayslip } from '../common/payslip.js';
import { recordTime } from '../common/clock.js';
import { madeBetween } from '../common/dates.js';
import { ListQueryDto } from '../common/dto/list-query.dto.js';
import { currentActor } from '../common/actor.js';
import { optionalText } from '../common/text.js';
import { applyStock } from '../common/stock.js';
import { Person } from '../people/entities/person.entity.js';
import { Product } from '../products/entities/product.entity.js';
import { PurchaseLine } from '../purchases/entities/purchase-line.entity.js';
import { Purchase } from '../purchases/entities/purchase.entity.js';
import { SaleLine } from '../sales/entities/sale-line.entity.js';
import { Sale } from '../sales/entities/sale.entity.js';
import { Transaction } from '../transactions/entities/transaction.entity.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import { SaveReturnDto } from './dto/save-return.dto.js';
import { StockReturnLine } from './entities/stock-return-line.entity.js';
import { ReturnKind, StockReturn } from './entities/stock-return.entity.js';

type SourceLine = {
  productId: string;
  productName: string;
  productCode: string;
  soldQty: number;
  returnedQty: number;
  unitPrice: number;
};

type StoredLine = {
  productId: string;
  qty: number;
  unitPrice: number;
  discount: number;
};

export type ReturnView = {
  id: string;
  kind: ReturnKind;
  reference: string;
  sourceId: string;
  sourceReference: string;
  partyId: string;
  partyName: string;
  warehouseId: string;
  warehouseName: string;
  lines: {
    key: string;
    productId: string;
    productName: string;
    productCode: string;
    qty: number;
    unitPrice: number;
    discount: number;
    lineTotal: number;
  }[];
  discount: number;
  subtotal: number;
  grandTotal: number;
  paidAmount: number;
  due: number;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod | null;
  bankId: string | null;
  bankName: string | null;
  createdAt: string;
  createdById: string | null;
};

@Injectable()
export class ReturnsService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(StockReturn)
    private readonly documents: Repository<StockReturn>,
    @InjectRepository(Transaction)
    private readonly transactions: Repository<Transaction>,
    @InjectRepository(Bank)
    private readonly banks: Repository<Bank>,
  ) {}

  /** The returns of one kind, narrowed to a warehouse, a person or some days. */
  search(kind: ReturnKind, query: ListQueryDto = {}) {
    const where: FindOptionsWhere<StockReturn> = {};
    const made = madeBetween(query.from, query.to);
    if (made) where.createdAt = made;
    if (query.warehouseId?.trim()) where.warehouseId = query.warehouseId.trim();
    if (query.partyId?.trim()) where.partyId = query.partyId.trim();
    return this.list(kind, where);
  }

  async list(kind: ReturnKind, where: FindOptionsWhere<StockReturn> = {}) {
    const documents = await this.documents.find({
      where: { ...where, kind },
      order: { createdAt: 'DESC' },
    });
    return this.presentMany(this.documents.manager, documents);
  }

  findSome(kind: ReturnKind, ids: string[]) {
    return this.list(kind, { id: In(ids) });
  }

  async one(kind: ReturnKind, id: string) {
    const document = await this.documents.findOne({ where: { id, kind } });
    if (!document) throw new NotFoundException(this.missing(kind));
    const [view] = await this.presentMany(this.documents.manager, [document]);
    return view;
  }

  async source(kind: ReturnKind, sourceId: string) {
    const loaded = await this.loadSource(kind, sourceId);
    const returned = await this.returnedQty(kind, sourceId);
    return {
      id: loaded.document.id,
      reference: loaded.document.reference,
      partyId: loaded.document.partyId,
      partyName: loaded.partyName,
      warehouseId: loaded.document.warehouseId,
      warehouseName: loaded.warehouseName,
      createdAt: iso(loaded.document.createdAt),
      lines: loaded.lines.map((line) => ({
        ...line,
        returnedQty: returned.get(line.productId) ?? 0,
        availableQty: round2(line.soldQty - (returned.get(line.productId) ?? 0)),
      })),
    };
  }

  create(kind: ReturnKind, body: SaveReturnDto) {
    return this.dataSource.transaction(async (manager) => {
      if (!body.sourceId) throw new BadRequestException(kind === 'sale' ? 'Choose a sale' : 'Choose a purchase');
      // Two returns of the same document wait for each other, so together they cannot exceed what was sold.
      await holdLock(manager, `return:${body.sourceId}`);
      const loaded = await this.loadSource(kind, body.sourceId, manager);
      assertWarehouse(loaded.document.warehouseId);
      const returned = await this.returnedQty(kind, body.sourceId, undefined, manager);
      const priced = this.priceLines(body.lines, loaded.lines, returned);
      const status = loaded.document.fulfillmentStatus;
      const fulfilled = kind === 'sale' ? !status || status === 'delivered' || status === 'completed' : !status || status === 'received';
      if (!fulfilled) {
        throw new BadRequestException(kind === 'sale' ? 'This sale is not completed yet' : 'This purchase is not received yet');
      }
      const now = recordTime();
      const id = randomUUID();
      const reference = await takeReference(manager, StockReturn, kind === 'sale' ? 'SR' : 'PRT');
      const sign = this.stockSign(kind);
      await applyStock(manager, loaded.document.warehouseId, priced, sign, { kind: `${kind}-return`, id, reference });
      const document = await manager.save(StockReturn, {
        id,
        kind,
        reference,
        sourceId: loaded.document.id,
        sourceReference: loaded.document.reference,
        partyId: loaded.document.partyId,
        warehouseId: loaded.document.warehouseId,
        discount: 0,
        paymentStatus: 'pending',
        paymentMethod: null,
        bankId: null,
        paidAmount: 0,
        notes: optionalText(body.notes),
        createdAt: now,
        createdById: currentActor(),
      });
      await this.replaceLines(manager, id, priced);
      const [view] = await this.presentMany(manager, [document]);
      return view;
    });
  }

  update(kind: ReturnKind, id: string, body: SaveReturnDto) {
    return this.dataSource.transaction(async (manager) => {
      const current = await manager.findOne(StockReturn, {
        where: { id, kind },
        lock: { mode: 'pessimistic_write' },
      });
      if (!current) throw new NotFoundException(this.missing(kind));
      const loaded = await this.loadSource(kind, current.sourceId, manager);
      const returned = await this.returnedQty(kind, current.sourceId, id, manager);
      const priced = this.priceLines(body.lines, loaded.lines, returned);
      const grandTotal = round2(priced.reduce((sum, line) => sum + round2(line.qty * line.unitPrice), 0));
      if (Number(current.paidAmount) - grandTotal > 0.001) {
        throw new BadRequestException('The new total is less than the amount already paid');
      }
      const previous = await manager.find(StockReturnLine, {
        where: { documentId: id },
        order: { sortOrder: 'ASC' },
      });
      const source = { kind: `${kind}-return` as const, id, reference: current.reference };
      const undo = (this.stockSign(kind) * -1) as 1 | -1;
      await applyStock(
        manager,
        current.warehouseId,
        previous.map((line) => ({
          productId: line.productId,
          qty: Number(line.qty),
        })),
        undo,
        { ...source, undo: true },
      );
      await applyStock(manager, current.warehouseId, priced, this.stockSign(kind), source);
      const paymentStatus: PaymentStatus =
        Number(current.paidAmount) <= 0 ? 'pending' : Number(current.paidAmount) + 0.001 >= grandTotal ? 'paid' : 'partial';
      current.paymentStatus = paymentStatus;
      current.notes = optionalText(body.notes);
      await manager.save(current);
      await this.replaceLines(manager, id, priced);
      const [view] = await this.presentMany(manager, [current]);
      return view;
    });
  }

  remove(kind: ReturnKind, id: string) {
    return this.dataSource.transaction(async (manager) => {
      const document = await manager.findOne(StockReturn, {
        where: { id, kind },
        lock: { mode: 'pessimistic_write' },
      });
      if (!document) throw new NotFoundException(this.missing(kind));
      const previous = await manager.find(StockReturnLine, {
        where: { documentId: id },
      });
      const undo = (this.stockSign(kind) * -1) as 1 | -1;
      await applyStock(
        manager,
        document.warehouseId,
        previous.map((line) => ({
          productId: line.productId,
          qty: Number(line.qty),
        })),
        undo,
        { kind: `${kind}-return`, id, reference: document.reference, undo: true },
      );
      await manager.delete(StockReturnLine, { documentId: id });
      await manager.delete(StockReturn, { id });
      const payments = await manager.find(Transaction, {
        where: { source: this.txSource(kind), sourceId: id },
      });
      await manager.delete(Transaction, {
        source: this.txSource(kind),
        sourceId: id,
      });
      payments.forEach((payment) => removePayslip(payment.payslipUrl));
      return { deleted: true };
    });
  }

  async payments(kind: ReturnKind, id: string) {
    const exists = await this.documents.findOne({ where: { id, kind } });
    if (!exists) throw new NotFoundException(this.missing(kind));
    const rows = await this.transactions.find({
      where: { source: this.txSource(kind), sourceId: id },
      order: { createdAt: 'ASC' },
    });
    const banks = await this.banks.find();
    return rows.map((transaction) => this.txView(transaction, banks));
  }

  addPayment(
    kind: ReturnKind,
    id: string,
    body: {
      amount?: number;
      paymentMethod?: string | null;
      bankId?: string | null;
      payslipUrl?: string | null;
    },
  ) {
    return this.dataSource.transaction(async (manager) => {
      const document = await manager.findOne(StockReturn, {
        where: { id, kind },
        lock: { mode: 'pessimistic_write' },
      });
      if (!document) throw new NotFoundException(this.missing(kind));
      const [view] = await this.presentMany(manager, [document]);
      if (view.due <= 0.001) throw new BadRequestException('This return is already paid');
      const method = body.paymentMethod;
      if (method !== 'cash' && method !== 'bank') throw new BadRequestException('Choose a payment method');
      const banks = await manager.find(Bank);
      let bankId: string | null = null;
      if (method === 'bank') {
        if (!banks.some((bank) => bank.id === body.bankId && bank.kind !== 'cash')) throw new BadRequestException('Choose a bank');
        bankId = body.bankId ?? null;
      } else {
        bankId = (await cashBank(manager)).id;
      }
      const amount = round2(Number(body.amount));
      if (!Number.isFinite(amount) || amount <= 0 || amount - view.due > 0.001) {
        throw new BadRequestException('Payment must be more than zero and no more than the amount due');
      }
      const direction = kind === 'sale' ? 'out' : 'in';
      const slip = method === 'bank' ? payslipUrl(body.payslipUrl) : null;
      const paidAmount = round2(Number(document.paidAmount) + amount);
      const paymentStatus: PaymentStatus = paidAmount + 0.001 >= view.grandTotal ? 'paid' : 'partial';
      document.paidAmount = paidAmount;
      document.paymentStatus = paymentStatus;
      document.paymentMethod = method;
      document.bankId = bankId;
      await manager.save(document);
      const party = await manager.findOne(Person, {
        where: { id: document.partyId },
      });
      await manager.save(Transaction, {
        id: randomUUID(),
        source: this.txSource(kind),
        sourceId: document.id,
        reference: document.reference,
        partyName: party?.name ?? view.partyName,
        method,
        bankId,
        payslipUrl: slip,
        direction,
        amount,
        warehouseId: document.warehouseId,
        createdById: document.createdById,
        createdAt: recordTime(),
      });
      const [next] = await this.presentMany(manager, [document]);
      return next;
    });
  }

  async openDues(kind: ReturnKind, partyId: string) {
    const views = await this.list(kind, {
      partyId,
      paymentStatus: Not('paid'),
    });
    return views.filter((document) => document.due > 0.001).sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  /** What is still owed back to, or by, each person on returns. */
  async dues(kind: ReturnKind, partyIds?: string[]) {
    const totals = new Map<string, number>();
    for (const document of await this.list(kind, {
      paymentStatus: Not('paid'),
      ...(partyIds ? { partyId: In(partyIds) } : {}),
    })) {
      totals.set(document.partyId, round2((totals.get(document.partyId) ?? 0) + document.due));
    }
    return totals;
  }

  partyUsed(partyId: string) {
    return this.documents.exists({ where: { partyId } });
  }

  async assertNoReturns(kind: ReturnKind, sourceId: string) {
    const used = await this.documents.exists({ where: { kind, sourceId } });
    if (used) {
      throw new BadRequestException(
        kind === 'sale' ? 'This sale has a return. Delete the return first.' : 'This purchase has a return. Delete the return first.',
      );
    }
  }

  async assertQtyCovers(kind: ReturnKind, sourceId: string, lines: { productId?: string; qty?: number }[]) {
    const returned = await this.returnedQty(kind, sourceId);
    if (returned.size === 0) return;
    const next = new Map<string, number>();
    for (const line of lines) {
      if (!line.productId) continue;
      next.set(line.productId, round2((next.get(line.productId) ?? 0) + Number(line.qty ?? 0)));
    }
    for (const [productId, qty] of returned) {
      if ((next.get(productId) ?? 0) + 0.001 < qty) {
        throw new BadRequestException(
          kind === 'sale'
            ? 'Sold quantity cannot be less than the quantity already returned'
            : 'Purchased quantity cannot be less than the quantity already returned',
        );
      }
    }
  }

  private async presentMany(manager: EntityManager, documents: StockReturn[]): Promise<ReturnView[]> {
    if (!documents.length) return [];
    const lineRows = await manager.find(StockReturnLine, {
      where: { documentId: In(documents.map((document) => document.id)) },
      order: { sortOrder: 'ASC' },
    });
    const [people, warehouses, banks, products] = (
      await Promise.all([
        manager.find(Person, {
          where: {
            id: In([...new Set(documents.map((document) => document.partyId))]),
          },
        }),
        manager.find(Warehouse),
        manager.find(Bank),
        manager.find(Product, {
          where: {
            id: In([...new Set(lineRows.map((line) => line.productId))]),
          },
        }),
      ])
    ).map((rows) => asMap<{ id: string }>(rows)) as [Map<string, Person>, Map<string, Warehouse>, Map<string, Bank>, Map<string, Product>];
    const linesOf = groupBy(lineRows, (line) => line.documentId);
    return documents.map((document) => {
      const lines = (linesOf.get(document.id) ?? []).map((line, index) => {
        const product = products.get(line.productId);
        const gross = round2(Number(line.qty) * Number(line.unitPrice));
        const discount = Math.min(Math.max(Number(line.discount), 0), gross);
        return {
          key: `${line.productId}-${index}`,
          productId: line.productId,
          productName: product?.name ?? 'Deleted product',
          productCode: product?.code ?? '—',
          qty: Number(line.qty),
          unitPrice: Number(line.unitPrice),
          discount,
          lineTotal: round2(gross - discount),
        };
      });
      const subtotal = round2(lines.reduce((sum, line) => sum + line.lineTotal, 0));
      const grandTotal = round2(subtotal - Number(document.discount));
      const party = people.get(document.partyId);
      return {
        id: document.id,
        kind: document.kind,
        reference: document.reference,
        sourceId: document.sourceId,
        sourceReference: document.sourceReference,
        partyId: document.partyId,
        partyName: party?.name ?? 'Unknown',
        warehouseId: document.warehouseId,
        warehouseName: warehouses.get(document.warehouseId)?.name ?? 'Unknown',
        bankId: document.bankId,
        bankName: banks.get(document.bankId ?? '')?.name ?? null,
        lines,
        discount: Number(document.discount),
        subtotal,
        grandTotal,
        paidAmount: Number(document.paidAmount),
        due: round2(grandTotal - Number(document.paidAmount)),
        paymentStatus: document.paymentStatus,
        paymentMethod: document.paymentMethod,
        notes: document.notes ?? null,
        createdAt: iso(document.createdAt),
        createdById: document.createdById ?? null,
      };
    });
  }

  private async loadSource(kind: ReturnKind, sourceId: string, manager = this.dataSource.manager) {
    const document =
      kind === 'sale'
        ? await manager.findOne(Sale, { where: { id: sourceId } })
        : await manager.findOne(Purchase, { where: { id: sourceId } });
    if (!document) throw new NotFoundException(kind === 'sale' ? 'Sale not found' : 'Purchase not found');
    const rawLines =
      kind === 'sale'
        ? await manager.find(SaleLine, {
            where: { documentId: sourceId },
            order: { sortOrder: 'ASC' },
          })
        : await manager.find(PurchaseLine, {
            where: { documentId: sourceId },
            order: { sortOrder: 'ASC' },
          });
    const [people, warehouses, products] = await Promise.all([
      manager.find(Person, { where: { id: document.partyId } }),
      manager.find(Warehouse, { where: { id: document.warehouseId } }),
      manager.find(Product, {
        where: { id: In(rawLines.map((line) => line.productId)) },
      }),
    ]);
    const grouped = new Map<string, { soldQty: number; net: number }>();
    for (const line of rawLines) {
      const gross = round2(Number(line.qty) * Number(line.unitPrice));
      const discount = Math.min(Math.max(Number(line.discount ?? 0), 0), gross);
      const payable = payableAmount(round2(gross - discount), Number(line.tax ?? 0), taxTypeOf(line.taxType));
      const current = grouped.get(line.productId) ?? { soldQty: 0, net: 0 };
      current.soldQty = round2(current.soldQty + Number(line.qty));
      current.net = round2(current.net + payable);
      grouped.set(line.productId, current);
    }
    const subtotal = round2([...grouped.values()].reduce((sum, line) => sum + line.net, 0));
    const weight = subtotal > 0 ? (subtotal - Number(document.discount)) / subtotal : 1;
    const lines: SourceLine[] = [...grouped.entries()].map(([productId, line]) => {
      const product = products.find((item) => item.id === productId);
      const unit = line.soldQty > 0 ? round2((line.net / line.soldQty) * weight) : 0;
      return {
        productId,
        productName: product?.name ?? 'Deleted product',
        productCode: product?.code ?? '—',
        soldQty: line.soldQty,
        returnedQty: 0,
        unitPrice: unit,
      };
    });
    const role = kind === 'sale' ? 'customer' : 'supplier';
    return {
      document,
      lines,
      partyName: people.find((person) => person.id === document.partyId && person.role === role)?.name ?? 'Unknown',
      warehouseName: warehouses.find((warehouse) => warehouse.id === document.warehouseId)?.name ?? 'Unknown',
    };
  }

  private async returnedQty(kind: ReturnKind, sourceId: string, exceptId?: string, manager = this.dataSource.manager) {
    const documents = await manager.find(StockReturn, {
      where: { kind, sourceId },
    });
    const ids = documents.map((document) => document.id).filter((id) => id !== exceptId);
    const totals = new Map<string, number>();
    if (!ids.length) return totals;
    const rows = await manager.find(StockReturnLine, {
      where: { documentId: In(ids) },
    });
    for (const line of rows) {
      totals.set(line.productId, round2((totals.get(line.productId) ?? 0) + Number(line.qty)));
    }
    return totals;
  }

  private priceLines(input: SaveReturnDto['lines'], source: SourceLine[], returned: Map<string, number>): StoredLine[] {
    if (!Array.isArray(input) || input.length === 0) throw new BadRequestException('Enter a quantity to return');
    const lines: StoredLine[] = [];
    const seen = new Set<string>();
    for (const line of input) {
      const product = source.find((item) => item.productId === line.productId);
      if (!product) throw new BadRequestException('A selected product is not on this document');
      if (seen.has(product.productId)) throw new BadRequestException(`${product.productName} is listed more than once`);
      seen.add(product.productId);
      const qty = round2(Number(line.qty));
      if (!Number.isFinite(qty) || qty <= 0) continue;
      const available = round2(product.soldQty - (returned.get(product.productId) ?? 0));
      if (qty - available > 0.001) {
        throw new BadRequestException(`${product.productName} cannot be returned above ${available.toFixed(2)}`);
      }
      lines.push({
        productId: product.productId,
        qty,
        unitPrice: product.unitPrice,
        discount: 0,
      });
    }
    if (!lines.length) throw new BadRequestException('Enter a quantity to return');
    return lines;
  }

  private async replaceLines(manager: EntityManager, documentId: string, lines: StoredLine[]) {
    await manager.delete(StockReturnLine, { documentId });
    if (!lines.length) return;
    await manager.save(
      StockReturnLine,
      lines.map((line, index) => ({
        id: randomUUID(),
        documentId,
        productId: line.productId,
        qty: line.qty,
        unitPrice: line.unitPrice,
        discount: line.discount,
        sortOrder: index,
      })),
    );
  }

  private txView(transaction: Transaction, banks: Bank[]) {
    return {
      id: transaction.id,
      source: transaction.source,
      sourceId: transaction.sourceId,
      reference: transaction.reference,
      partyName: transaction.partyName,
      method: transaction.method,
      bankId: transaction.bankId,
      bankName: banks.find((bank) => bank.id === transaction.bankId)?.name ?? null,
      payslipUrl: transaction.payslipUrl,
      direction: transaction.direction,
      amount: Number(transaction.amount),
      warehouseId: transaction.warehouseId,
      createdById: transaction.createdById,
      createdAt: iso(transaction.createdAt),
    };
  }

  private stockSign(kind: ReturnKind): 1 | -1 {
    return kind === 'sale' ? 1 : -1;
  }

  private txSource(kind: ReturnKind) {
    return kind === 'sale' ? ('sale-return' as const) : ('purchase-return' as const);
  }

  private missing(kind: ReturnKind) {
    return kind === 'sale' ? 'Sale return not found' : 'Purchase return not found';
  }
}

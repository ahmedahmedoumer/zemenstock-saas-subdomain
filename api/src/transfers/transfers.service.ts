import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, In, Repository } from 'typeorm';
import { limitedAccess } from '../access/context.js';
import { assertWarehouse } from '../access/policy.js';
import type { TransferStatus } from '../common/enums.js';
import { instantOnDay, dayRange } from '../common/dates.js';
import { asDay, iso, round2 } from '../common/money.js';
import { missingAsNull } from '../common/missing.js';
import { asMap, groupBy } from '../common/lookup.js';
import { nextReference, takeReference } from '../common/reference.js';
import { currentActor } from '../common/actor.js';
import { optionalText } from '../common/text.js';
import { applyStock } from '../common/stock.js';
import { Person } from '../people/entities/person.entity.js';
import { Product } from '../products/entities/product.entity.js';
import { Stock } from '../products/entities/stock.entity.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import { chargesEnabled } from '../settings/commercial.js';
import { ListQueryDto } from '../common/dto/list-query.dto.js';
import { CreateTransferDto } from './dto/create-transfer.dto.js';
import { TransferLine } from './entities/transfer-line.entity.js';
import { Transfer } from './entities/transfer.entity.js';

@Injectable()
export class TransfersService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Transfer)
    private readonly transfers: Repository<Transfer>,
    @InjectRepository(TransferLine)
    private readonly lines: Repository<TransferLine>,
    @InjectRepository(Warehouse)
    private readonly warehouses: Repository<Warehouse>,
    @InjectRepository(Person)
    private readonly people: Repository<Person>,
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
    @InjectRepository(Stock)
    private readonly stocks: Repository<Stock>,
  ) {}

  findSome(ids: string[]) {
    return Promise.all(ids.map((id) => this.findOne(id).catch(missingAsNull))).then((rows) => rows.filter((row) => row !== null));
  }

  async findOne(id: string) {
    const transfer = await this.transfers.findOne({ where: { id } });
    if (!transfer) throw new NotFoundException('Transfer not found');
    const [lines, warehouses, people] = await Promise.all([
      this.lines.find({ where: { documentId: id }, order: { id: 'ASC' } }),
      this.warehouses.find(),
      this.people.find({
        where: {
          id: In([transfer.receiverId, transfer.approvedBy].filter((value): value is string => Boolean(value))),
        },
      }),
    ]);
    const products = await this.products.find({
      where: { id: In(lines.map((line) => line.productId)) },
    });
    return this.present(transfer, lines, warehouses, people, products);
  }

  async findAll(query: ListQueryDto = {}) {
    const [transfers, lines, warehouses, people, products] = await Promise.all([
      this.transfers.find({ order: { createdAt: 'DESC' } }),
      this.lines.find({ order: { id: 'ASC' } }),
      this.warehouses.find(),
      this.people.find(),
      this.products.find(),
    ]);
    const linesOf = groupBy(lines, (line) => line.documentId);
    const names = asMap(products);
    const warehouseId = query.warehouseId?.trim();
    const status = query.status?.trim();
    const { from, to } = dayRange(query.from, query.to);
    return transfers
      .filter((transfer) => {
        if (warehouseId && transfer.fromWarehouseId !== warehouseId && transfer.toWarehouseId !== warehouseId) return false;
        if (status && transfer.status !== status) return false;
        const day = asDay(transfer.createdAt);
        if (from && day && day < from) return false;
        if (to && day && day > to) return false;
        return true;
      })
      .map((transfer) => this.present(transfer, linesOf.get(transfer.id) ?? [], warehouses, people, products, names));
  }

  async nextReference() {
    return {
      reference: await nextReference(this.transfers.manager, Transfer, 'TR'),
    };
  }

  async create(body: CreateTransferDto) {
    const ids = wantedIds(body.lines);
    const [warehouses, products, stocks, people] = await Promise.all([
      this.warehouses.find(),
      this.products.find({ where: { id: In(ids) } }),
      this.stocks.find({
        where: { productId: In(ids), warehouseId: body.fromWarehouseId ?? '' },
      }),
      this.people.find({ where: { id: body.receiverId ?? '' } }),
    ]);
    const from = warehouses.find((warehouse) => warehouse.id === body.fromWarehouseId);
    const to = warehouses.find((warehouse) => warehouse.id === body.toWarehouseId);
    if (!from || !to) throw new BadRequestException('Choose the source and destination warehouses');
    assertWarehouse(from.id);
    if (from.id === to.id) throw new BadRequestException('Choose two different warehouses');
    const receiver = people.find((person) => person.id === body.receiverId) ?? null;
    if (!receiver || !this.assigned(receiver, to.id)) {
      throw new BadRequestException('Choose a receiver assigned to the destination warehouse');
    }
    const charges = await chargesEnabled(this.transfers.manager);
    const parsed = this.parseLines(body.lines, products, stocks, from.id, charges);
    const { transfer, lines } = await this.dataSource.transaction(async (manager) => {
      const transfer = await manager.save(Transfer, {
        id: randomUUID(),
        reference: await takeReference(manager, Transfer, 'TR'),
        fromWarehouseId: from.id,
        toWarehouseId: to.id,
        receiverId: receiver.id,
        status: 'pending',
        approvedBy: null,
        createdAt: instantOnDay(body.date),
        decidedAt: null,
        notes: optionalText(body.notes),
        createdById: currentActor(),
        discount: charges ? moneyAmount(body.discount) : 0,
        orderTax: charges ? moneyAmount(body.orderTax) : 0,
        shipping: moneyAmount(body.shipping),
      });
      const lines = await manager.save(
        TransferLine,
        parsed.map((line) => ({
          id: randomUUID(),
          documentId: transfer.id,
          productId: line.productId,
          qty: line.qty,
          unitCost: line.unitCost,
          discount: line.discount,
          tax: line.tax,
        })),
      );
      return { transfer, lines };
    });
    return this.present(transfer, lines, warehouses, people, products);
  }

  async decide(id: string, chosenUserId: string | undefined, status: 'approved' | 'rejected') {
    // The owner records who decided. Anyone else can only decide as themselves.
    const access = limitedAccess();
    const userId = access ? (access.personId ?? undefined) : chosenUserId;
    return this.dataSource.transaction(async (manager) => {
      const transfer = await manager.findOne(Transfer, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!transfer) throw new NotFoundException('Transfer not found');
      if (transfer.status !== 'pending') throw new BadRequestException('This transfer is already decided');
      const user = await manager.findOne(Person, {
        where: { id: userId ?? '', role: 'user' },
      });
      if (!user || !this.assigned(user, transfer.toWarehouseId)) {
        throw new BadRequestException('Only a user assigned to the destination warehouse can decide this transfer');
      }
      const lines = await manager.find(TransferLine, {
        where: { documentId: id },
      });
      if (status === 'approved') {
        const movement = lines.map((line) => ({
          productId: line.productId,
          qty: Number(line.qty),
        }));
        const source = { kind: 'transfer' as const, id: transfer.id, reference: transfer.reference };
        await applyStock(manager, transfer.fromWarehouseId, movement, -1, source);
        await applyStock(manager, transfer.toWarehouseId, movement, 1, source);
      }
      transfer.status = status;
      transfer.approvedBy = user.id;
      transfer.decidedAt = new Date();
      await manager.save(transfer);
      const [warehouses, people, products] = await Promise.all([
        manager.find(Warehouse),
        manager.find(Person, {
          where: {
            id: In([transfer.receiverId, transfer.approvedBy].filter((value): value is string => Boolean(value))),
          },
        }),
        manager.find(Product, {
          where: { id: In(lines.map((line) => line.productId)) },
        }),
      ]);
      return this.present(transfer, lines, warehouses, people, products);
    });
  }

  private assigned(user: Person | null, warehouseId: string) {
    return Boolean(user && user.role === 'user' && (user.allWarehouses || (user.warehouseIds ?? []).includes(warehouseId) || user.warehouseId === warehouseId));
  }

  private parseLines(input: CreateTransferDto['lines'], products: Product[], stocks: Stock[], warehouseId: string, charges = true) {
    if (!Array.isArray(input) || input.length === 0) throw new BadRequestException('Add at least one product');
    const merged = new Map<string, number>();
    for (const line of input) {
      const product = products.find((item) => item.id === line.productId);
      if (!product) throw new BadRequestException('Choose a product');
      const qty = Number(line.qty);
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new BadRequestException(`Quantity for ${product.name} must be greater than zero`);
      }
      merged.set(product.id, round2((merged.get(product.id) ?? 0) + qty));
    }
    const lines: {
      productId: string;
      qty: number;
      unitCost: number;
      discount: number;
      tax: number;
    }[] = [];
    for (const [productId, qty] of merged) {
      const product = products.find((item) => item.id === productId);
      if (!product) throw new BadRequestException('Choose a product');
      const available = stocks.find((stock) => stock.productId === productId && stock.warehouseId === warehouseId)?.qty ?? 0;
      if (available + 0.0001 < qty) {
        throw new BadRequestException(`${product.name} does not have enough stock in the source warehouse`);
      }
      const source = input.find((line) => line.productId === productId);
      const priced = pricedLine(product, qty, source?.unitCost, charges ? source?.discount : 0, charges ? source?.tax : 0);
      lines.push({ productId, qty, ...priced });
    }
    return lines;
  }

  private present(transfer: Transfer, lines: TransferLine[], warehouses: Warehouse[], people: Person[], products: Product[], names = asMap(products)) {
    const approver = people.find((person) => person.id === transfer.approvedBy);
    const receiver = people.find((person) => person.id === transfer.receiverId);
    return {
      id: transfer.id,
      reference: transfer.reference,
      fromWarehouseId: transfer.fromWarehouseId,
      toWarehouseId: transfer.toWarehouseId,
      fromWarehouseName: warehouses.find((warehouse) => warehouse.id === transfer.fromWarehouseId)?.name ?? 'Unknown',
      toWarehouseName: warehouses.find((warehouse) => warehouse.id === transfer.toWarehouseId)?.name ?? 'Unknown',
      receiverId: transfer.receiverId ?? null,
      receiverName: receiver?.name ?? null,
      status: transfer.status as TransferStatus,
      approvedBy: transfer.approvedBy,
      approverName: approver?.name ?? null,
      date: asDay(transfer.createdAt),
      createdAt: iso(transfer.createdAt),
      decidedAt: transfer.decidedAt ? iso(transfer.decidedAt) : null,
      notes: transfer.notes ?? null,
      discount: Number(transfer.discount ?? 0),
      orderTax: Number(transfer.orderTax ?? 0),
      shipping: Number(transfer.shipping ?? 0),
      createdById: transfer.createdById ?? null,
      lines: lines
        .filter((line) => line.documentId === transfer.id)
        .map((line) => {
          const product = names.get(line.productId);
          return {
            productId: line.productId,
            qty: Number(line.qty),
            productName: product?.name ?? 'Deleted product',
            productCode: product?.code ?? '—',
            unitCost: Number(line.unitCost ?? product?.cost ?? 0),
            discount: Number(line.discount ?? 0),
            tax: Number(line.tax ?? 0),
          };
        }),
    };
  }
}

function wantedIds(lines: CreateTransferDto['lines']) {
  return Array.isArray(lines) ? lines.flatMap((line) => (line?.productId ? [line.productId] : [])) : [];
}

function moneyAmount(value: number | undefined) {
  const amount = Number(value ?? 0);
  if (!Number.isFinite(amount) || amount < 0) throw new BadRequestException('Amounts must be zero or greater');
  return round2(amount);
}

function pricedLine(product: Product, qty: number, unitCost: number | undefined, discount: number | undefined, tax: number | undefined) {
  const cost = Number.isFinite(Number(unitCost)) ? round2(Number(unitCost)) : round2(Number(product.cost));
  const gross = round2(cost * qty);
  const rate = Number(product.discount ?? 0) / 100;
  const taxRate = Number(product.orderTax ?? 0) / 100;
  const fallbackDiscount = round2(gross * rate);
  const net = round2(gross - fallbackDiscount);
  const fallbackTax = product.taxType === 'inclusive' ? round2(taxRate === 0 ? 0 : net - net / (1 + taxRate)) : round2(net * taxRate);
  return {
    unitCost: cost,
    discount: Number.isFinite(Number(discount)) ? round2(Number(discount)) : fallbackDiscount,
    tax: Number.isFinite(Number(tax)) ? round2(Number(tax)) : fallbackTax,
  };
}

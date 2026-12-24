import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { In, Repository } from 'typeorm';
import { assertWarehouse } from '../access/policy.js';
import { currentActor } from '../common/actor.js';
import type { PaymentMethod, PaymentStatus } from '../common/enums.js';
import { payableAmount, resolveLineTax, taxTypeOf, tradeUnit } from '../common/line-tax.js';
import { iso, round2 } from '../common/money.js';
import { inOneTransaction } from '../common/one-transaction.js';
import { holdLock, nextReference, takeReference } from '../common/reference.js';
import { optionalText } from '../common/text.js';
import { Person } from '../people/entities/person.entity.js';
import { Product } from '../products/entities/product.entity.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import { CreateTradeDto } from './dto/create-trade.dto.js';
import { SaleDraftLine } from './entities/sale-draft-line.entity.js';
import { SaleDraft, type SaleDraftStatus } from './entities/sale-draft.entity.js';
import { Sale } from './entities/sale.entity.js';
import { SalesService } from './sales.service.js';

const paymentStatuses = new Set<PaymentStatus>(['pending', 'partial', 'paid']);
const paymentMethods = new Set<PaymentMethod>(['bank', 'cash']);
const fulfillmentStatuses = new Set(['pending', 'ordered', 'completed', 'delivered']);

@Injectable()
export class SaleDraftsService {
  constructor(
    @InjectRepository(SaleDraft)
    private readonly drafts: Repository<SaleDraft>,
    @InjectRepository(SaleDraftLine)
    private readonly lines: Repository<SaleDraftLine>,
    @InjectRepository(Person)
    private readonly people: Repository<Person>,
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
    @InjectRepository(Warehouse)
    private readonly warehouses: Repository<Warehouse>,
    @InjectRepository(Sale)
    private readonly sales: Repository<Sale>,
    private readonly salesService: SalesService,
  ) {}

  async findAll() {
    const [rows, lines, people, warehouses, products, sales] = await Promise.all([
      this.drafts.find({ order: { createdAt: 'DESC' } }),
      this.lines.find({ order: { sortOrder: 'ASC' } }),
      this.people.find(),
      this.warehouses.find(),
      this.products.find(),
      this.sales.find(),
    ]);
    return rows.map((row) => this.present(row, lines, people, warehouses, products, sales));
  }

  async findOne(id: string) {
    const row = await this.require(id);
    const [lines, people, warehouses, products, sales] = await Promise.all([
      this.lines.find({
        where: { documentId: id },
        order: { sortOrder: 'ASC' },
      }),
      this.people.find(),
      this.warehouses.find(),
      this.products.find(),
      this.sales.find(),
    ]);
    return this.present(row, lines, people, warehouses, products, sales);
  }

  async nextReference() {
    return {
      reference: await nextReference(this.drafts.manager, SaleDraft, 'SD'),
    };
  }

  async create(body: CreateTradeDto) {
    const saved = await inOneTransaction(this.drafts.manager.dataSource, () => this.write(null, body));
    return this.findOne(saved.id);
  }

  async update(id: string, body: CreateTradeDto) {
    const current = await this.require(id);
    this.assertPending(current);
    await inOneTransaction(this.drafts.manager.dataSource, () => this.write(current, body));
    return this.findOne(id);
  }

  async remove(id: string) {
    const current = await this.require(id);
    this.assertPending(current);
    await this.lines.delete({ documentId: id });
    await this.drafts.delete({ id });
    return { deleted: true };
  }

  /** The sale and the approval are saved together, and a second approval waits and is then refused. */
  async approve(id: string) {
    await inOneTransaction(this.drafts.manager.dataSource, async () => {
      await holdLock(this.drafts.manager, `draft:${id}`);
      await this.approveNow(id);
    });
    return this.findOne(id);
  }

  private async approveNow(id: string) {
    const owner = await this.requireOwner();
    const current = await this.require(id);
    this.assertPending(current);
    const lines = await this.lines.find({
      where: { documentId: id },
      order: { sortOrder: 'ASC' },
    });
    const sale = await this.salesService.create({
      partyId: current.partyId,
      warehouseId: current.warehouseId,
      discount: Number(current.discount),
      paymentStatus: current.paymentStatus,
      paymentMethod: current.paymentMethod,
      bankId: current.bankId,
      paidAmount: Number(current.paidAmount),
      fulfillmentStatus: current.fulfillmentStatus,
      notes: current.notes,
      date: current.date ?? undefined,
      lines: lines.map((line) => ({
        productId: line.productId,
        qty: Number(line.qty),
        unitPrice: Number(line.unitPrice),
        discount: Number(line.discount),
        unit: line.unit ?? undefined,
        tax: Number(line.tax ?? 0),
        taxType: line.taxType,
      })),
    });
    current.status = 'approved';
    current.saleId = sale.id;
    current.approvedById = owner.id;
    current.approvedAt = new Date();
    await this.drafts.save(current);
  }

  async reject(id: string) {
    const owner = await this.requireOwner();
    const current = await this.require(id);
    this.assertPending(current);
    current.status = 'rejected';
    current.approvedById = owner.id;
    current.approvedAt = new Date();
    await this.drafts.save(current);
    return this.findOne(id);
  }

  private async write(current: SaleDraft | null, body: CreateTradeDto) {
    const customer = await this.people.findOne({
      where: { id: body.partyId ?? '', role: 'customer' },
    });
    if (!customer) throw new BadRequestException('Choose a customer');
    const warehouse = await this.warehouses.findOne({
      where: { id: body.warehouseId ?? '' },
    });
    if (!warehouse) throw new BadRequestException('Choose a warehouse');
    assertWarehouse(warehouse.id);
    const parsed = await this.parseLines(body.lines);
    const subtotal = round2(parsed.reduce((sum, line) => sum + line.payable, 0));
    const discount = round2(Number(body.discount ?? 0));
    if (!Number.isFinite(discount) || discount < 0) throw new BadRequestException('Discount must be zero or greater');
    if (discount > subtotal) throw new BadRequestException('Discount cannot be more than the total');
    const payment = this.paymentOf(body, round2(subtotal - discount));
    const fulfillment = body.fulfillmentStatus ?? 'delivered';
    if (!fulfillmentStatuses.has(fulfillment)) throw new BadRequestException('Choose a status');
    const id = current?.id ?? randomUUID();
    const reference = current?.reference ?? (await takeReference(this.drafts.manager, SaleDraft, 'SD'));
    await this.drafts.save({
      id,
      reference,
      partyId: customer.id,
      warehouseId: warehouse.id,
      discount,
      paymentStatus: payment.status,
      paymentMethod: payment.method,
      bankId: payment.bankId,
      paidAmount: payment.paidAmount,
      fulfillmentStatus: fulfillment,
      notes: optionalText(body.notes),
      date: body.date?.trim() || null,
      status: current?.status ?? 'pending',
      saleId: current?.saleId ?? null,
      createdAt: current?.createdAt ?? new Date(),
      createdById: current?.createdById ?? currentActor(),
      approvedById: current?.approvedById ?? null,
      approvedAt: current?.approvedAt ?? null,
    });
    await this.lines.delete({ documentId: id });
    await this.lines.save(
      parsed.map((line, index) =>
        this.lines.create({
          id: randomUUID(),
          documentId: id,
          productId: line.productId,
          qty: line.qty,
          unitPrice: line.unitPrice,
          discount: line.discount,
          unit: line.unit,
          tax: line.tax,
          taxType: line.taxType,
          sortOrder: index,
        }),
      ),
    );
    return { id };
  }

  private paymentOf(body: CreateTradeDto, grandTotal: number) {
    const status = body.paymentStatus;
    if (!status || !paymentStatuses.has(status as PaymentStatus)) throw new BadRequestException('Choose a payment status');
    const paymentStatus = status as PaymentStatus;
    if (paymentStatus === 'pending')
      return {
        status: paymentStatus,
        method: null,
        bankId: null,
        paidAmount: 0,
      };
    const method = body.paymentMethod;
    if (!method || !paymentMethods.has(method as PaymentMethod)) throw new BadRequestException('Choose a payment method');
    const paidAmount = paymentStatus === 'paid' ? grandTotal : round2(Number(body.paidAmount));
    if (paymentStatus === 'partial' && (!Number.isFinite(paidAmount) || paidAmount <= 0 || paidAmount >= grandTotal)) {
      throw new BadRequestException('Partial payment must be more than zero and less than the total');
    }
    return {
      status: paymentStatus,
      method: method as PaymentMethod,
      bankId: method === 'bank' ? (body.bankId ?? null) : null,
      paidAmount,
    };
  }

  private async parseLines(input: CreateTradeDto['lines']) {
    if (!Array.isArray(input) || input.length === 0) throw new BadRequestException('Add at least one product');
    const ids = [...new Set(input.map((line) => line.productId).filter((id): id is string => Boolean(id)))];
    const products = await this.products.find({
      where: { id: In(ids.length ? ids : ['__none__']) },
    });
    return input.map((line) => {
      const product = products.find((item) => item.id === line.productId);
      if (!product) throw new BadRequestException('Choose a product');
      const qty = Number(line.qty);
      const unitPrice = Number(line.unitPrice);
      if (!Number.isFinite(qty) || qty <= 0) throw new BadRequestException(`Quantity for ${product.name} must be greater than zero`);
      if (!Number.isFinite(unitPrice) || unitPrice < 0) throw new BadRequestException(`Price for ${product.name} must be zero or greater`);
      const gross = round2(round2(qty) * round2(unitPrice));
      const discount = round2(Number(line.discount ?? 0));
      if (!Number.isFinite(discount) || discount < 0 || discount > gross) {
        throw new BadRequestException(`Discount for ${product.name} cannot be more than the line total`);
      }
      const priced = resolveLineTax({
        qty: round2(qty),
        unitPrice: round2(unitPrice),
        discount,
        suppliedTax: line.tax,
        suppliedType: line.taxType,
        productRate: Number(product.orderTax ?? 0),
        productType: product.taxType,
      });
      if (!Number.isFinite(priced.tax) || priced.tax < 0) {
        throw new BadRequestException(`Tax for ${product.name} must be zero or greater`);
      }
      return {
        productId: product.id,
        qty: round2(qty),
        unitPrice: round2(unitPrice),
        discount,
        unit: tradeUnit('sale', product, line.unit),
        tax: priced.tax,
        taxType: priced.taxType,
        payable: priced.payable,
      };
    });
  }

  private async require(id: string) {
    const row = await this.drafts.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Sale draft not found');
    return row;
  }

  private assertPending(row: SaleDraft) {
    if (row.status !== 'pending') throw new BadRequestException('This draft is already ' + row.status);
  }

  private async requireOwner() {
    const actorId = currentActor();
    const person = actorId ? await this.people.findOne({ where: { id: actorId } }) : null;
    if (!person?.owner) throw new ForbiddenException('Only the owner can approve a sale draft');
    return person;
  }

  private present(row: SaleDraft, lines: SaleDraftLine[], people: Person[], warehouses: Warehouse[], products: Product[], sales: Sale[]) {
    const own = lines.filter((line) => line.documentId === row.id).sort((left, right) => left.sortOrder - right.sortOrder);
    const viewLines = own.map((line, index) => {
      const product = products.find((item) => item.id === line.productId);
      const gross = round2(Number(line.qty) * Number(line.unitPrice));
      const discount = Math.min(Math.max(Number(line.discount ?? 0), 0), gross);
      const taxType = taxTypeOf(line.taxType);
      return {
        key: `${line.productId}-${index}`,
        productId: line.productId,
        productName: product?.name ?? 'Deleted product',
        productCode: product?.code ?? '—',
        qty: Number(line.qty),
        unit: line.unit || tradeUnit('sale', product ?? { unit: '' }),
        unitPrice: Number(line.unitPrice),
        discount,
        tax: Number(line.tax ?? 0),
        taxType,
        lineTotal: payableAmount(round2(gross - discount), Number(line.tax ?? 0), taxType),
      };
    });
    const subtotal = round2(viewLines.reduce((sum, line) => sum + line.lineTotal, 0));
    const discount = Number(row.discount);
    const grandTotal = round2(subtotal - discount);
    const paidAmount = Number(row.paidAmount);
    const customer = people.find((person) => person.id === row.partyId);
    const sale = sales.find((item) => item.id === row.saleId);
    return {
      id: row.id,
      reference: row.reference,
      partyId: row.partyId,
      partyName: customer?.name ?? 'Unknown',
      warehouseId: row.warehouseId,
      warehouseName: warehouses.find((warehouse) => warehouse.id === row.warehouseId)?.name ?? 'Unknown',
      lines: viewLines,
      discount,
      subtotal,
      grandTotal,
      paidAmount,
      due: round2(Math.max(grandTotal - paidAmount, 0)),
      paymentStatus: row.paymentStatus,
      paymentMethod: row.paymentMethod,
      bankId: row.bankId,
      fulfillmentStatus: row.fulfillmentStatus,
      notes: row.notes,
      date: row.date ?? iso(row.createdAt).slice(0, 10),
      createdAt: iso(row.createdAt),
      createdById: row.createdById,
      status: row.status satisfies SaleDraftStatus,
      saleId: row.saleId,
      saleReference: sale?.reference ?? null,
    };
  }
}

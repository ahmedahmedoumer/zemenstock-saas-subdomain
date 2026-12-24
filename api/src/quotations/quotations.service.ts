import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { In, Repository } from 'typeorm';
import { assertWarehouse } from '../access/policy.js';
import { asDay, iso, round2 } from '../common/money.js';
import { nextReference, takeReference } from '../common/reference.js';
import { currentActor } from '../common/actor.js';
import { optionalText } from '../common/text.js';
import { Person } from '../people/entities/person.entity.js';
import { Product } from '../products/entities/product.entity.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import { chargesEnabled } from '../settings/commercial.js';
import { dayRange } from '../common/dates.js';
import { ListQueryDto } from '../common/dto/list-query.dto.js';
import { CreateQuotationDto } from './dto/create-quotation.dto.js';
import { QuotationLine } from './entities/quotation-line.entity.js';
import { Quotation, type QuotationStatus } from './entities/quotation.entity.js';

const statuses = new Set<QuotationStatus>(['draft', 'sent', 'accepted', 'cancelled']);

@Injectable()
export class QuotationsService {
  constructor(
    @InjectRepository(Quotation)
    private readonly quotations: Repository<Quotation>,
    @InjectRepository(QuotationLine)
    private readonly lines: Repository<QuotationLine>,
    @InjectRepository(Person)
    private readonly people: Repository<Person>,
    @InjectRepository(Warehouse)
    private readonly warehouses: Repository<Warehouse>,
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
  ) {}

  async findAll(query: ListQueryDto = {}) {
    const [rows, lines, people, warehouses, products] = await Promise.all([
      this.quotations.find({ order: { createdAt: 'DESC' } }),
      this.lines.find({ order: { sortOrder: 'ASC' } }),
      this.people.find(),
      this.warehouses.find(),
      this.products.find(),
    ]);
    const partyId = query.partyId?.trim();
    const warehouseId = query.warehouseId?.trim();
    const status = query.status?.trim();
    const { from, to } = dayRange(query.from, query.to);
    return rows
      .filter((row) => {
        if (partyId && row.partyId !== partyId) return false;
        if (warehouseId && row.warehouseId !== warehouseId) return false;
        if (status && row.status !== status) return false;
        const day = asDay(row.createdAt);
        if (from && day && day < from) return false;
        if (to && day && day > to) return false;
        return true;
      })
      .map((row) => this.present(row, lines, people, warehouses, products));
  }

  async findOne(id: string) {
    const row = await this.quotations.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Quotation not found');
    const [lines, people, warehouses, products] = await Promise.all([
      this.lines.find({
        where: { documentId: id },
        order: { sortOrder: 'ASC' },
      }),
      this.people.find(),
      this.warehouses.find(),
      this.products.find(),
    ]);
    return this.present(row, lines, people, warehouses, products);
  }

  async nextReference() {
    return {
      reference: await nextReference(this.quotations.manager, Quotation, 'QT'),
    };
  }

  async create(body: CreateQuotationDto) {
    const customer = await this.people.findOne({
      where: { id: body.partyId ?? '', role: 'customer' },
    });
    if (!customer) throw new BadRequestException('Choose a customer');
    const warehouse = await this.warehouses.findOne({
      where: { id: body.warehouseId ?? '' },
    });
    if (!warehouse) throw new BadRequestException('Choose a warehouse');
    assertWarehouse(warehouse.id);
    const charges = await chargesEnabled(this.quotations.manager);
    const parsed = await this.parseLines(body.lines, charges);
    const subtotal = round2(parsed.reduce((sum, line) => sum + line.qty * line.unitPrice - line.discount, 0));
    const discount = charges ? round2(Number(body.discount ?? 0)) : 0;
    if (!Number.isFinite(discount) || discount < 0) throw new BadRequestException('Discount must be zero or greater');
    if (discount > subtotal) throw new BadRequestException('Discount cannot be more than the total');
    const id = randomUUID();
    const { quotation, lines } = await this.quotations.manager.transaction(async (manager) => {
      const quotation = await manager.save(Quotation, {
        id,
        reference: await takeReference(manager, Quotation, 'QT'),
        partyId: customer.id,
        warehouseId: warehouse.id,
        discount,
        notes: optionalText(body.notes),
        validUntil: this.parseDay(body.validUntil),
        status: 'draft',
        createdAt: new Date(),
        createdById: currentActor(),
      });
      const lines = await manager.save(
        QuotationLine,
        parsed.map((line, index) => ({
          id: randomUUID(),
          documentId: id,
          productId: line.productId,
          qty: line.qty,
          unitPrice: line.unitPrice,
          discount: line.discount,
          sortOrder: index,
        })),
      );
      return { quotation, lines };
    });
    const products = await this.products.find({
      where: { id: In(parsed.map((line) => line.productId)) },
    });
    return this.present(quotation, lines, [customer], [warehouse], products);
  }

  async update(id: string, body: CreateQuotationDto) {
    const current = await this.quotations.findOne({ where: { id } });
    if (!current) throw new NotFoundException('Quotation not found');
    const customer = await this.people.findOne({
      where: { id: body.partyId ?? '', role: 'customer' },
    });
    if (!customer) throw new BadRequestException('Choose a customer');
    const warehouse = await this.warehouses.findOne({
      where: { id: body.warehouseId ?? '' },
    });
    if (!warehouse) throw new BadRequestException('Choose a warehouse');
    assertWarehouse(warehouse.id);
    const charges = await chargesEnabled(this.quotations.manager);
    const parsed = await this.parseLines(body.lines, charges);
    const subtotal = round2(parsed.reduce((sum, line) => sum + line.qty * line.unitPrice - line.discount, 0));
    const discount = charges ? round2(Number(body.discount ?? 0)) : 0;
    if (!Number.isFinite(discount) || discount < 0) throw new BadRequestException('Discount must be zero or greater');
    if (discount > subtotal) throw new BadRequestException('Discount cannot be more than the total');
    current.partyId = customer.id;
    current.warehouseId = warehouse.id;
    current.discount = discount;
    current.notes = optionalText(body.notes);
    current.validUntil = this.parseDay(body.validUntil);
    await this.quotations.save(current);
    await this.lines.delete({ documentId: id });
    const lines = await this.lines.save(
      parsed.map((line, index) => ({
        id: randomUUID(),
        documentId: id,
        productId: line.productId,
        qty: line.qty,
        unitPrice: line.unitPrice,
        discount: line.discount,
        sortOrder: index,
      })),
    );
    const products = await this.products.find({
      where: { id: In(parsed.map((line) => line.productId)) },
    });
    return this.present(current, lines, [customer], [warehouse], products);
  }

  async updateStatus(id: string, status: string | undefined) {
    if (!status || !statuses.has(status as QuotationStatus)) throw new BadRequestException('Choose a status');
    const quotation = await this.quotations.findOne({ where: { id } });
    if (!quotation) throw new NotFoundException('Quotation not found');
    quotation.status = status as QuotationStatus;
    await this.quotations.save(quotation);
    return this.findOne(id);
  }

  async remove(id: string) {
    const quotation = await this.quotations.findOne({ where: { id } });
    if (!quotation) throw new NotFoundException('Quotation not found');
    await this.lines.delete({ documentId: id });
    await this.quotations.delete({ id });
    return { deleted: true };
  }

  private parseDay(value: string | null | undefined) {
    if (!value?.trim()) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new BadRequestException('Valid until is not a valid date');
    return value;
  }

  private async parseLines(input: CreateQuotationDto['lines'], charges = true) {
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
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new BadRequestException(`Quantity for ${product.name} must be greater than zero`);
      }
      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        throw new BadRequestException(`Price for ${product.name} must be zero or greater`);
      }
      const gross = round2(round2(qty) * round2(unitPrice));
      const discount = charges ? round2(Number(line.discount ?? 0)) : 0;
      if (!Number.isFinite(discount) || discount < 0) {
        throw new BadRequestException(`Discount for ${product.name} must be zero or greater`);
      }
      if (discount > gross) {
        throw new BadRequestException(`Discount for ${product.name} cannot be more than the line total`);
      }
      return {
        productId: product.id,
        qty: round2(qty),
        unitPrice: round2(unitPrice),
        discount,
      };
    });
  }

  private present(row: Quotation, lines: QuotationLine[], people: Person[], warehouses: Warehouse[], products: Product[]) {
    const own = lines.filter((line) => line.documentId === row.id).sort((left, right) => left.sortOrder - right.sortOrder);
    const viewLines = own.map((line, index) => {
      const product = products.find((item) => item.id === line.productId);
      const gross = round2(Number(line.qty) * Number(line.unitPrice));
      const discount = Math.min(Math.max(Number(line.discount ?? 0), 0), gross);
      const lineTotal = round2(gross - discount);
      return {
        key: `${line.productId}-${index}`,
        productId: line.productId,
        productName: product?.name ?? 'Deleted product',
        productCode: product?.code ?? '—',
        qty: Number(line.qty),
        unitPrice: Number(line.unitPrice),
        discount,
        lineTotal,
      };
    });
    const subtotal = round2(viewLines.reduce((sum, line) => sum + line.lineTotal, 0));
    const discount = Number(row.discount);
    const customer = people.find((person) => person.id === row.partyId);
    return {
      id: row.id,
      reference: row.reference,
      partyId: row.partyId,
      partyName: customer?.name ?? 'Unknown',
      warehouseId: row.warehouseId,
      warehouseName: warehouses.find((warehouse) => warehouse.id === row.warehouseId)?.name ?? 'Unknown',
      discount,
      notes: row.notes,
      validUntil: asDay(row.validUntil),
      date: asDay(row.validUntil) ?? asDay(row.createdAt),
      status: row.status,
      lines: viewLines,
      subtotal,
      grandTotal: round2(subtotal - discount),
      createdAt: iso(row.createdAt),
      createdById: row.createdById ?? null,
    };
  }
}

import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Person } from '../people/entities/person.entity.js';
import { Product } from '../products/entities/product.entity.js';
import { readTradeSheet } from '../common/trade-import.js';
import { TradeEngine } from '../common/trade.engine.js';
import { Transaction } from '../transactions/entities/transaction.entity.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import { ReturnsService } from '../returns/returns.service.js';
import { TradesQueryDto } from '../common/dto/trades-query.dto.js';
import { wantsPage } from '../common/pagination.js';
import { CreateTradeDto } from './dto/create-trade.dto.js';
import { PaymentDto } from './dto/payment.dto.js';
import { SaleLine } from './entities/sale-line.entity.js';
import { Sale } from './entities/sale.entity.js';

function hasTradeFilters(query: TradesQueryDto) {
  return Boolean(
    query.reference?.trim() ||
      query.party?.trim() ||
      query.warehouse?.trim() ||
      query.status?.trim() ||
      query.fulfillmentStatus?.trim(),
  );
}

@Injectable()
export class SalesService {
  private readonly trade: TradeEngine<Sale, SaleLine>;

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Sale)
    private readonly sales: Repository<Sale>,
    private readonly returns: ReturnsService,
  ) {
    this.trade = new TradeEngine(dataSource, 'sale', Sale, SaleLine, 'SL');
  }

  findAll(): ReturnType<TradeEngine<Sale, SaleLine>['list']>;
  findAll(query: TradesQueryDto): ReturnType<TradeEngine<Sale, SaleLine>['listPage']>;
  findAll(query?: TradesQueryDto) {
    if (!query || (!wantsPage(query) && !hasTradeFilters(query))) return this.trade.list();
    return this.trade.listPage(query);
  }

  findOne(id: string) {
    return this.trade.one(id);
  }

  nextReference() {
    return this.trade.nextReference();
  }

  create(body: CreateTradeDto) {
    return this.trade.create(body);
  }

  async update(id: string, body: CreateTradeDto) {
    await this.returns.assertQtyCovers('sale', id, body.lines ?? []);
    return this.trade.update(id, body);
  }

  async remove(id: string) {
    await this.returns.assertNoReturns('sale', id);
    return this.trade.remove(id);
  }

  payments(id: string) {
    return this.trade.payments(id);
  }

  addPayment(id: string, body: PaymentDto) {
    return this.trade.addPayment(id, body);
  }

  listPayments() {
    return this.trade.paymentList();
  }

  openDues(partyId: string) {
    return this.trade.openDues(partyId);
  }

  partyUsed(partyId: string) {
    return this.sales.exists({ where: { partyId } });
  }

  async importFile(buffer: Buffer, filename: string) {
    const parsed = readTradeSheet(buffer, filename, 'customer');
    const [people, warehouses, products, existing] = await Promise.all([
      this.dataSource.getRepository(Person).find(),
      this.dataSource.getRepository(Warehouse).find(),
      this.dataSource.getRepository(Product).find(),
      this.sales.find(),
    ]);
    const seen = new Set(existing.map((sale) => sale.reference.toLowerCase()));
    const errors = [...parsed.errors];
    let created = 0;
    for (const document of parsed.documents) {
      try {
        if (document.reference && seen.has(document.reference.toLowerCase())) {
          throw new BadRequestException(`Reference "${document.reference}" already exists`);
        }
        const customer = people.find((person) => person.role === 'customer' && person.name.toLowerCase() === document.party.toLowerCase());
        if (!customer) throw new BadRequestException(`Unknown customer "${document.party}"`);
        const warehouse = warehouses.find((item) => item.name.toLowerCase() === document.warehouse.toLowerCase());
        if (!warehouse) throw new BadRequestException(`Unknown warehouse "${document.warehouse}"`);
        const lines = document.lines.map((line) => {
          const product = products.find((item) => item.code.toLowerCase() === line.productCode.toLowerCase());
          if (!product) throw new BadRequestException(`Unknown product code "${line.productCode}"`);
          return { productId: product.id, qty: Number(line.qty), unitPrice: Number(line.unitPrice), discount: Number(line.discount || 0) };
        });
        const status = document.paymentStatus || 'pending';
        const view = await this.trade.create({
          partyId: customer.id,
          warehouseId: warehouse.id,
          discount: 0,
          paymentStatus: status,
          paymentMethod: status === 'pending' ? null : document.paymentMethod || 'cash',
          paidAmount: status === 'partial' ? Number(document.paidAmount) : undefined,
          lines,
        });
        if (document.reference) {
          await this.sales.update({ id: view.id }, { reference: document.reference });
          await this.dataSource.getRepository(Transaction).update({ source: 'sale', sourceId: view.id }, { reference: document.reference });
          seen.add(document.reference.toLowerCase());
        }
        created += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Invalid sale';
        errors.push(`Row ${document.firstRow}: ${message}`);
      }
    }
    return { created, errors };
  }
}

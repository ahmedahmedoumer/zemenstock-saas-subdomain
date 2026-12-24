import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, In, Repository } from 'typeorm';
import { assertWarehouse } from '../access/policy.js';
import { instantOnDay, dayRange } from '../common/dates.js';
import { asDay, iso, round2 } from '../common/money.js';
import { missingAsNull } from '../common/missing.js';
import { asMap, groupBy } from '../common/lookup.js';
import { nextReference, takeReference } from '../common/reference.js';
import { currentActor } from '../common/actor.js';
import { nameStockSource } from '../common/stock.js';
import { optionalText } from '../common/text.js';
import { Product } from '../products/entities/product.entity.js';
import { Stock } from '../products/entities/stock.entity.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import { ListQueryDto } from '../common/dto/list-query.dto.js';
import { CreateAdjustmentDto } from './dto/create-adjustment.dto.js';
import { AdjustmentLine } from './entities/adjustment-line.entity.js';
import { Adjustment } from './entities/adjustment.entity.js';

type PreparedLine = {
  productId: string;
  systemQty: number;
  actualQty: number;
  difference: number;
};

@Injectable()
export class AdjustmentsService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Adjustment)
    private readonly adjustments: Repository<Adjustment>,
    @InjectRepository(AdjustmentLine)
    private readonly lines: Repository<AdjustmentLine>,
  ) {}

  async findAll(query: ListQueryDto = {}) {
    const [rows, lines, warehouses, products] = await Promise.all([
      this.adjustments.find({ order: { createdAt: 'DESC' } }),
      this.lines.find(),
      this.dataSource.getRepository(Warehouse).find(),
      this.dataSource.getRepository(Product).find(),
    ]);
    const linesOf = groupBy(lines, (line) => line.documentId);
    const names = asMap(products);
    const warehouseId = query.warehouseId?.trim();
    const { from, to } = dayRange(query.from, query.to);
    return rows
      .filter((row) => {
        if (warehouseId && row.warehouseId !== warehouseId) return false;
        const day = asDay(row.createdAt);
        if (from && day && day < from) return false;
        if (to && day && day > to) return false;
        return true;
      })
      .map((row) => this.present(row, linesOf.get(row.id) ?? [], warehouses, products, names));
  }

  findSome(ids: string[]) {
    return Promise.all(ids.map((id) => this.findOne(id).catch(missingAsNull))).then((rows) => rows.filter((row) => row !== null));
  }

  async findOne(id: string) {
    const row = await this.adjustments.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Adjustment not found');
    const [lines, warehouses, products] = await Promise.all([
      this.lines.find({ where: { documentId: id } }),
      this.dataSource.getRepository(Warehouse).find(),
      this.dataSource.getRepository(Product).find(),
    ]);
    return this.present(row, lines, warehouses, products);
  }

  async nextReference() {
    return {
      reference: await nextReference(this.adjustments.manager, Adjustment, 'AD'),
    };
  }

  async create(body: CreateAdjustmentDto) {
    return this.dataSource.transaction(async (manager) => {
      const warehouse = await manager.findOne(Warehouse, {
        where: { id: body.warehouseId ?? '' },
      });
      if (!warehouse) throw new BadRequestException('Choose a warehouse');
      assertWarehouse(warehouse.id);
      const prepared = await this.prepare(manager, warehouse.id, body.lines);
      const changed = prepared.filter((line) => Math.abs(line.difference) > 0.001);
      if (!changed.length) throw new BadRequestException('Change at least one quantity so stock matches the count');
      const now = instantOnDay(body.date);
      const id = randomUUID();
      const reference = await takeReference(manager, Adjustment, 'AD');
      await this.apply(manager, warehouse.id, changed, 1, now, { id, reference });
      const adjustment = await manager.save(Adjustment, {
        id,
        reference,
        warehouseId: warehouse.id,
        notes: optionalText(body.notes),
        createdAt: now,
        createdById: currentActor(),
      });
      const stored = await manager.save(
        AdjustmentLine,
        changed.map((line) => ({
          id: randomUUID(),
          documentId: id,
          productId: line.productId,
          systemQty: line.systemQty,
          actualQty: line.actualQty,
          difference: line.difference,
        })),
      );
      const products = await manager.find(Product, {
        where: { id: In(changed.map((line) => line.productId)) },
      });
      return this.present(adjustment, stored, [warehouse], products);
    });
  }

  async update(id: string, body: CreateAdjustmentDto) {
    return this.dataSource.transaction(async (manager) => {
      const adjustment = await manager.findOne(Adjustment, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!adjustment) throw new NotFoundException('Adjustment not found');
      const existing = await manager.find(AdjustmentLine, {
        where: { documentId: id },
      });
      const now = new Date();
      if (existing.length) {
        await this.apply(
          manager,
          adjustment.warehouseId,
          existing.map((line) => ({
            productId: line.productId,
            systemQty: Number(line.systemQty),
            actualQty: Number(line.actualQty),
            difference: Number(line.difference),
          })),
          -1,
          now,
          adjustment,
        );
      }
      const warehouse = await manager.findOne(Warehouse, {
        where: { id: body.warehouseId ?? '' },
      });
      if (!warehouse) throw new BadRequestException('Choose a warehouse');
      assertWarehouse(warehouse.id);
      const prepared = await this.prepare(manager, warehouse.id, body.lines);
      const changed = prepared.filter((line) => Math.abs(line.difference) > 0.001);
      if (!changed.length) throw new BadRequestException('Change at least one quantity so stock matches the count');
      await this.apply(manager, warehouse.id, changed, 1, now, adjustment);
      adjustment.warehouseId = warehouse.id;
      adjustment.notes = optionalText(body.notes);
      if (body.date) adjustment.createdAt = instantOnDay(body.date);
      await manager.save(adjustment);
      await manager.delete(AdjustmentLine, { documentId: id });
      const stored = await manager.save(
        AdjustmentLine,
        changed.map((line) => ({
          id: randomUUID(),
          documentId: id,
          productId: line.productId,
          systemQty: line.systemQty,
          actualQty: line.actualQty,
          difference: line.difference,
        })),
      );
      const products = await manager.find(Product, {
        where: { id: In(changed.map((line) => line.productId)) },
      });
      return this.present(adjustment, stored, [warehouse], products);
    });
  }

  async remove(id: string) {
    return this.dataSource.transaction(async (manager) => {
      const adjustment = await manager.findOne(Adjustment, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!adjustment) throw new NotFoundException('Adjustment not found');
      const lines = await manager.find(AdjustmentLine, {
        where: { documentId: id },
      });
      await this.apply(
        manager,
        adjustment.warehouseId,
        lines.map((line) => ({
          productId: line.productId,
          systemQty: Number(line.systemQty),
          actualQty: Number(line.actualQty),
          difference: Number(line.difference),
        })),
        -1,
        new Date(),
        adjustment,
      );
      await manager.delete(AdjustmentLine, { documentId: id });
      await manager.delete(Adjustment, { id });
      return { deleted: true };
    });
  }

  private async prepare(manager: DataSource['manager'], warehouseId: string, input: CreateAdjustmentDto['lines']): Promise<PreparedLine[]> {
    if (!Array.isArray(input) || input.length === 0) throw new BadRequestException('Add at least one product');
    const ids = [...new Set(input.map((line) => line.productId).filter((id): id is string => Boolean(id)))];
    const products = await manager.find(Product, {
      where: { id: In(ids) },
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
    const stocks = ids.length
      ? await manager
          .createQueryBuilder(Stock, 'stock')
          .setLock('pessimistic_write')
          .where('stock.productId IN (:...ids)', { ids })
          .andWhere('stock.warehouseId = :warehouseId', { warehouseId })
          .getMany()
      : [];
    const seen = new Set<string>();
    const lines: PreparedLine[] = [];
    for (const line of input) {
      const product = products.find((item) => item.id === line.productId);
      if (!product) throw new BadRequestException('Choose a product');
      if (seen.has(product.id)) throw new BadRequestException(`${product.name} is already on this adjustment`);
      seen.add(product.id);
      const actualQty = round2(Number(line.actualQty));
      if (!Number.isFinite(actualQty) || actualQty < 0) {
        throw new BadRequestException(`Counted quantity for ${product.name} must be zero or greater`);
      }
      const systemQty = round2(stocks.find((stock) => stock.productId === product.id)?.qty ?? 0);
      lines.push({
        productId: product.id,
        systemQty,
        actualQty,
        difference: round2(actualQty - systemQty),
      });
    }
    return lines;
  }

  private async apply(manager: DataSource['manager'], warehouseId: string, lines: PreparedLine[], direction: 1 | -1, now: Date, adjustment: { id: string; reference: string }) {
    await nameStockSource(manager, { kind: 'adjustment', id: adjustment.id, reference: adjustment.reference, undo: direction < 0 });
    const ids = lines.map((line) => line.productId);
    const products = await manager.find(Product, {
      where: { id: In(ids) },
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
    const stocks = await manager
      .createQueryBuilder(Stock, 'stock')
      .setLock('pessimistic_write')
      .where('stock.productId IN (:...ids)', { ids })
      .andWhere('stock.warehouseId = :warehouseId', { warehouseId })
      .getMany();
    for (const line of lines) {
      const product = products.find((item) => item.id === line.productId);
      if (!product) throw new BadRequestException('A product on this adjustment no longer exists');
      const stock = stocks.find((item) => item.productId === line.productId);
      const current = round2(stock?.qty ?? 0);
      const next = round2(current + line.difference * direction);
      if (next < -0.0001) {
        throw new BadRequestException(`${product.name} does not have enough stock in this warehouse`);
      }
      if (stock) stock.qty = next;
      else {
        const created = manager.create(Stock, {
          id: randomUUID(),
          productId: line.productId,
          warehouseId,
          qty: next,
        });
        stocks.push(created);
      }
      product.updatedAt = now;
    }
    await manager.save(stocks);
    await manager.save(products);
  }

  private present(row: Adjustment, lines: AdjustmentLine[], warehouses: Warehouse[], products: Product[], names = asMap(products)) {
    const own = lines.filter((line) => line.documentId === row.id);
    const added = round2(own.filter((line) => Number(line.difference) > 0).reduce((sum, line) => sum + Number(line.difference), 0));
    const reduced = round2(own.filter((line) => Number(line.difference) < 0).reduce((sum, line) => sum + Math.abs(Number(line.difference)), 0));
    return {
      id: row.id,
      reference: row.reference,
      warehouseId: row.warehouseId,
      warehouseName: warehouses.find((warehouse) => warehouse.id === row.warehouseId)?.name ?? 'Unknown',
      notes: row.notes,
      added,
      reduced,
      date: asDay(row.createdAt),
      createdAt: iso(row.createdAt),
      createdById: row.createdById ?? null,
      lines: own.map((line) => {
        const product = names.get(line.productId);
        const difference = Number(line.difference);
        return {
          productId: line.productId,
          productName: product?.name ?? 'Deleted product',
          productCode: product?.code ?? '—',
          systemQty: Number(line.systemQty),
          actualQty: Number(line.actualQty),
          difference,
          action: difference > 0.001 ? 'add' : difference < -0.001 ? 'reduce' : 'same',
        };
      }),
    };
  }
}

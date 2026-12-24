import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { optionalText } from '../common/text.js';
import { referenceCache } from '../common/tenant-cache.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { Stock } from '../products/entities/stock.entity.js';
import { CreateWarehouseDto } from './dto/create-warehouse.dto.js';
import { UpdateWarehouseDto } from './dto/update-warehouse.dto.js';
import { Warehouse } from './entities/warehouse.entity.js';

const CACHE_KEY = 'warehouses:list';

@Injectable()
export class WarehousesService {
  constructor(
    @InjectRepository(Warehouse)
    private readonly warehouses: Repository<Warehouse>,
    @InjectRepository(Stock)
    private readonly stocks: Repository<Stock>,
    private readonly entitlements: EntitlementsService,
  ) {}

  async findAll() {
    const cached = referenceCache.get<ReturnType<WarehousesService['present']>[]>(CACHE_KEY);
    if (cached) return cached;
    const rows = await this.warehouses.find({ order: { createdAt: 'ASC' } });
    const presented = rows.map((warehouse) => this.present(warehouse));
    referenceCache.set(CACHE_KEY, presented);
    return presented;
  }

  async create(body: CreateWarehouseDto) {
    const fields = this.parse(body);
    const existing = await this.warehouses
      .createQueryBuilder('warehouse')
      .where('LOWER(warehouse.name) = LOWER(:name)', { name: fields.name })
      .getOne();
    if (existing) throw new BadRequestException('A warehouse with this name already exists');
    await this.entitlements.assertRoom('warehouses', await this.warehouses.count());
    const warehouse = await this.warehouses.save({
      id: randomUUID(),
      ...fields,
    });
    referenceCache.invalidate(CACHE_KEY);
    return this.present(warehouse);
  }

  async update(id: string, body: UpdateWarehouseDto) {
    const warehouse = await this.warehouses.findOne({ where: { id } });
    if (!warehouse) throw new NotFoundException('Warehouse not found');
    const fields = this.parse({ ...body, name: body.name ?? warehouse.name });
    const clash = await this.warehouses
      .createQueryBuilder('warehouse')
      .where('LOWER(warehouse.name) = LOWER(:name)', { name: fields.name })
      .andWhere('warehouse.id != :id', { id })
      .getOne();
    if (clash) throw new BadRequestException('A warehouse with this name already exists');
    Object.assign(warehouse, fields);
    await this.warehouses.save(warehouse);
    referenceCache.invalidate(CACHE_KEY);
    return this.present(warehouse);
  }

  async remove(id: string) {
    const warehouse = await this.warehouses.findOne({ where: { id } });
    if (!warehouse) throw new NotFoundException('Warehouse not found');
    const total = await this.warehouses.count();
    if (total <= 1) throw new BadRequestException('Keep at least one warehouse');
    const stocked = await this.stocks
      .createQueryBuilder('stock')
      .where('stock.warehouseId = :id', { id })
      .andWhere('ABS(stock.qty) > 0.001')
      .getCount();
    if (stocked) throw new BadRequestException('Move or clear stock in this warehouse before deleting it');
    await this.stocks.delete({ warehouseId: id });
    await this.warehouses.delete({ id });
    referenceCache.invalidate(CACHE_KEY);
    return { deleted: true };
  }

  private parse(body: CreateWarehouseDto | UpdateWarehouseDto) {
    const name = body.name?.trim() ?? '';
    if (!name) throw new BadRequestException('Warehouse name is required');
    const email = optionalText(body.email);
    if (email && !email.includes('@')) throw new BadRequestException('Enter a valid email');
    return {
      name,
      phone: optionalText(body.phone),
      email,
      country: optionalText(body.country),
      city: optionalText(body.city),
      zipCode: optionalText(body.zipCode),
    };
  }

  private present(warehouse: Warehouse) {
    return {
      id: warehouse.id,
      name: warehouse.name,
      phone: warehouse.phone ?? null,
      email: warehouse.email ?? null,
      country: warehouse.country ?? null,
      city: warehouse.city ?? null,
      zipCode: warehouse.zipCode ?? null,
    };
  }
}

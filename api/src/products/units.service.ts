import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { requiredText } from '../common/text.js';
import { Unit } from './entities/unit.entity.js';

@Injectable()
export class UnitsService {
  constructor(
    @InjectRepository(Unit)
    private readonly units: Repository<Unit>,
  ) {}

  async findAll() {
    const rows = await this.units.find({ order: { createdAt: 'ASC' } });
    return rows.map((unit) => ({ id: unit.id, name: unit.name, shortName: unit.shortName }));
  }

  async create(body: { name?: string; shortName?: string }) {
    const name = requiredText(body.name, 'Name');
    const shortName = normalizeShort(body.shortName);
    if (!shortName) throw new BadRequestException('Enter a short name, such as pc');
    const rows = await this.units.find();
    if (rows.some((unit) => unit.name.toLowerCase() === name.toLowerCase() || unit.shortName === shortName)) {
      throw new BadRequestException('That unit or short name already exists');
    }
    const unit = await this.units.save({ id: randomUUID(), name, shortName });
    return { id: unit.id, name: unit.name, shortName: unit.shortName };
  }

  async remove(id: string) {
    const rows = await this.units.find();
    const unit = rows.find((item) => item.id === id);
    if (!unit) throw new NotFoundException('Unit not found');
    if (rows.length <= 1) throw new BadRequestException('Keep at least one unit');
    await this.units.delete({ id });
    return { deleted: true };
  }
}

function normalizeShort(value: string | undefined) {
  return (value ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
}

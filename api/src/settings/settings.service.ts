import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Person } from '../people/entities/person.entity.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import { optionalText } from '../common/text.js';
import { currentTenantId } from '../tenancy/context.js';
import { CompanySetting } from './company-setting.entity.js';

const DEFAULT_LANGUAGE = 'en';

export type CompanySettingsView = {
  company: string;
  phone: string;
  email: string;
  address: string;
  taxDiscountEnabled: boolean;
  allowNegativeSale: boolean;
  assistantEnabled: boolean;
  defaultCustomerId: string | null;
  defaultWarehouseId: string | null;
  language: string;
};

type CompanySettingsInput = {
  company?: string;
  phone?: string;
  email?: string;
  address?: string;
  taxDiscountEnabled?: boolean;
  allowNegativeSale?: boolean;
  assistantEnabled?: boolean;
  defaultCustomerId?: string | null;
  defaultWarehouseId?: string | null;
  language?: string;
};

@Injectable()
export class SettingsService {
  constructor(
    @InjectRepository(CompanySetting) private readonly settings: Repository<CompanySetting>,
    @InjectRepository(Person) private readonly people: Repository<Person>,
    @InjectRepository(Warehouse) private readonly warehouses: Repository<Warehouse>,
  ) {}

  async get(): Promise<CompanySettingsView> {
    const [row] = await this.settings.find({ take: 1 });
    return this.present(row);
  }

  async save(body: CompanySettingsInput): Promise<CompanySettingsView> {
    const tenantId = currentTenantId();
    if (!tenantId) throw new BadRequestException('Open this stock from its address.');
    const customerId = this.optionalId(body.defaultCustomerId);
    const warehouseId = this.optionalId(body.defaultWarehouseId);
    if (customerId) {
      const customer = await this.people.findOne({ where: { id: customerId, role: 'customer' } });
      if (!customer) throw new BadRequestException('Choose a customer');
    }
    if (warehouseId) {
      const warehouse = await this.warehouses.findOne({ where: { id: warehouseId } });
      if (!warehouse) throw new BadRequestException('Choose a warehouse');
    }
    const [current] = await this.settings.find({ take: 1 });
    const saved = await this.settings.save({
      tenantId,
      company: this.text(body.company, current?.company),
      phone: this.text(body.phone, current?.phone),
      email: this.text(body.email, current?.email),
      address: this.text(body.address, current?.address),
      taxDiscountEnabled: typeof body.taxDiscountEnabled === 'boolean' ? body.taxDiscountEnabled : current?.taxDiscountEnabled !== false,
      allowNegativeSale: typeof body.allowNegativeSale === 'boolean' ? body.allowNegativeSale : current?.allowNegativeSale === true,
      assistantEnabled: typeof body.assistantEnabled === 'boolean' ? body.assistantEnabled : current?.assistantEnabled === true,
      defaultCustomerId: customerId,
      defaultWarehouseId: warehouseId,
      language: this.language(body.language, current?.language),
    });
    return this.present(saved);
  }

  private present(row: CompanySetting | undefined): CompanySettingsView {
    return {
      company: row?.company ?? '',
      phone: row?.phone ?? '',
      email: row?.email ?? '',
      address: row?.address ?? '',
      taxDiscountEnabled: row?.taxDiscountEnabled !== false,
      allowNegativeSale: row?.allowNegativeSale === true,
      assistantEnabled: row?.assistantEnabled === true,
      defaultCustomerId: row?.defaultCustomerId ?? null,
      defaultWarehouseId: row?.defaultWarehouseId ?? null,
      language: row?.language || DEFAULT_LANGUAGE,
    };
  }

  private text(value: string | undefined, current: string | undefined) {
    return (optionalText(value ?? current) ?? '').slice(0, 180);
  }

  private language(value: string | undefined, current: string | undefined) {
    if (value === undefined) return current || DEFAULT_LANGUAGE;
    const code = String(value).trim().toLowerCase();
    if (!/^[a-z]{2,8}(-[a-z0-9]{2,8})?$/.test(code)) throw new BadRequestException('Choose a language');
    return code;
  }

  private optionalId(value: string | null | undefined) {
    return typeof value === 'string' ? optionalText(value) : null;
  }
}

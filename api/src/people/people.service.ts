import { BadRequestException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { In, IsNull, Repository } from 'typeorm';
import { coversPermissions, permissionsForGroup } from '../access/catalog.js';
import { currentAccess, limitedAccess } from '../access/context.js';
import { PermissionGroupsService } from '../access/permission-groups.service.js';
import { assertCan, denied } from '../access/policy.js';
import { AuditService, type AuditEntry } from '../audit/audit.service.js';
import { Bank } from '../banks/entities/bank.entity.js';
import type { PersonRole } from '../common/enums.js';
import { round2 } from '../common/money.js';
import { inOneTransaction } from '../common/one-transaction.js';
import { holdLock } from '../common/reference.js';
import { headerKey, readTabular } from '../common/sheet.js';
import { optionalText, requiredText } from '../common/text.js';
import { PurchasesService } from '../purchases/purchases.service.js';
import { ReturnsService } from '../returns/returns.service.js';
import { SalesService } from '../sales/sales.service.js';
import { DEFAULT_TENANT_ID } from '../tenancy/constants.js';
import { defaultTenantSlug } from '../tenancy/slug.js';
import { Tenant } from '../tenancy/tenant.entity.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import { CreatePersonDto } from './dto/create-person.dto.js';
import { PayDueDto } from './dto/pay-due.dto.js';
import { UpdatePersonDto } from './dto/update-person.dto.js';
import { Person } from './entities/person.entity.js';
import { endSessions } from './logins.js';

const ownerGroupId = 'admin';

type StaffAssignment = Pick<Person, 'permissionGroupId' | 'allWarehouses' | 'warehouseId' | 'warehouseIds'>;

@Injectable()
export class PeopleService implements OnModuleInit {
  constructor(
    @InjectRepository(Person)
    private readonly people: Repository<Person>,
    @InjectRepository(Warehouse)
    private readonly warehouses: Repository<Warehouse>,
    @InjectRepository(Bank)
    private readonly banks: Repository<Bank>,
    private readonly purchases: PurchasesService,
    private readonly sales: SalesService,
    private readonly returns: ReturnsService,
    private readonly groups: PermissionGroupsService,
    private readonly audit: AuditService,
  ) {}

  async onModuleInit() {
    await this.ensureOwner();
  }

  async findAll(role?: string) {
    const people = await this.people.find({
      where: role ? { role: role as PersonRole } : {},
      order: { createdAt: 'ASC' },
    });
    return this.presentMany(people);
  }

  async findSome(ids: string[]) {
    return this.presentMany(await this.people.find({ where: { id: In(ids) } }), ids);
  }

  async findOne(id: string) {
    const person = await this.people.findOne({ where: { id } });
    if (!person) throw new NotFoundException('Person not found');
    return this.presentOne(person);
  }

  async create(body: CreatePersonDto) {
    const warehouses = await this.warehouses.find();
    const parsed = this.parse(body, warehouses);
    if (parsed.role === 'user') await this.assertMayManageStaff('create', null, parsed);
    const person = await inOneTransaction(this.people.manager.dataSource, async (runner) => {
      const saved = await this.people.save({ id: randomUUID(), ...parsed });
      if (saved.role === 'user') await this.audit.record(runner.manager, this.entry('user.created', saved, staffDetails(saved)));
      return saved;
    });
    return this.presentOne(person);
  }

  async update(id: string, body: UpdatePersonDto) {
    const current = await this.people.findOne({ where: { id } });
    if (!current) throw new NotFoundException('Person not found');
    if (current.owner) throw new BadRequestException('The owner account cannot be changed');
    const warehouses = await this.warehouses.find();
    const parsed = this.parse({ ...body, role: current.role }, warehouses);
    if (body.permissionGroupId === undefined) parsed.permissionGroupId = current.permissionGroupId;
    if (current.role === 'user') await this.assertMayManageStaff('edit', current, parsed);
    const before = staffDetails(current);
    current.name = parsed.name;
    current.phone = parsed.phone;
    current.email = parsed.email;
    current.telegramUsername = parsed.telegramUsername;
    current.warehouseId = parsed.warehouseId;
    current.warehouseIds = parsed.warehouseIds;
    current.allWarehouses = parsed.allWarehouses;
    current.permissionGroupId = parsed.permissionGroupId;
    await inOneTransaction(this.people.manager.dataSource, async (runner) => {
      await this.people.save(current);
      if (current.role === 'user') {
        const after = staffDetails(current);
        const changed = Object.keys(after).filter((key) => JSON.stringify(after[key]) !== JSON.stringify(before[key]));
        await this.audit.record(
          runner.manager,
          this.entry('user.updated', current, {
            changes: Object.fromEntries(changed.map((key) => [key, { from: before[key], to: after[key] }])),
          }),
        );
      }
    });
    return this.presentOne(current);
  }

  /** Closes a staff account, or opens it again. Its records, role and password stay as they are. */
  async setStatus(id: string, active: unknown) {
    if (typeof active !== 'boolean') throw new BadRequestException('Choose whether the account is on or off');
    const person = await this.people.findOne({ where: { id } });
    if (!person) throw new NotFoundException('Person not found');
    if (person.role !== 'user') throw new BadRequestException('Only a user has an account to switch off');
    if (person.owner) throw new BadRequestException('The owner account cannot be changed');
    if (currentAccess()?.personId === id) throw new BadRequestException('You cannot switch off your own account');
    await this.assertMayManageStaff('edit', person, null);
    if (active === !person.disabledAt) return this.presentOne(person);
    await inOneTransaction(this.people.manager.dataSource, async (runner) => {
      person.disabledAt = active ? null : new Date();
      await this.people.save(person);
      if (!active) await endSessions(runner.manager, person.email);
      await this.audit.record(runner.manager, this.entry(active ? 'user.enabled' : 'user.disabled', person));
    });
    return this.presentOne(person);
  }

  private entry(action: AuditEntry['action'], person: Person, details?: Record<string, unknown>): AuditEntry {
    return { action, entityType: 'user', entityId: person.id, entityName: person.name, details };
  }

  /**
   * Answers whether a save would be accepted, without saving. The web app asks this before it
   * creates or changes the login that goes with a staff record.
   */
  async checkSave(id: string | null, body: CreatePersonDto) {
    if (!id) {
      const parsed = this.parse(body, await this.warehouses.find());
      if (parsed.role === 'user') await this.assertMayManageStaff('create', null, parsed);
      return {
        role: parsed.role,
        name: parsed.name,
        email: parsed.email,
        previousEmail: null,
      };
    }
    const current = await this.people.findOne({ where: { id } });
    if (!current) throw new NotFoundException('Person not found');
    if (current.owner) throw new BadRequestException('The owner account cannot be changed');
    const parsed = this.parse({ ...body, role: current.role }, await this.warehouses.find());
    if (body.permissionGroupId === undefined) parsed.permissionGroupId = current.permissionGroupId;
    if (current.role === 'user') await this.assertMayManageStaff('edit', current, parsed);
    return {
      role: current.role,
      name: parsed.name,
      email: parsed.email,
      previousEmail: current.email,
    };
  }

  async remove(id: string) {
    const person = await this.people.findOne({ where: { id } });
    if (!person) throw new NotFoundException('Person not found');
    if (person.owner) throw new BadRequestException('The owner account cannot be changed');
    if (person.role === 'user') await this.assertMayManageStaff('delete', person, null);
    const [usedPurchase, usedSale, usedReturn] = await Promise.all([
      this.purchases.partyUsed(id),
      this.sales.partyUsed(id),
      this.returns.partyUsed(id),
    ]);
    if (usedPurchase || usedSale || usedReturn) throw new BadRequestException('This person is used on a purchase, sale, or return');
    await inOneTransaction(this.people.manager.dataSource, async (runner) => {
      await this.people.delete({ id });
      if (person.role === 'user') await this.audit.record(runner.manager, this.entry('user.deleted', person, staffDetails(person)));
    });
    return { deleted: true };
  }

  async importFile(buffer: Buffer, filename: string, role: string) {
    if (role !== 'supplier' && role !== 'customer') throw new BadRequestException('Choose a supplier or customer import');
    const rows = readTabular(buffer, filename);
    if (rows.length < 2) throw new BadRequestException('The file needs a header and at least one person');
    const header = rows[0].map((cell) => headerKey(cell));
    if (!header.includes('name')) throw new BadRequestException('The file must include a name column');
    const existing = await this.people.find({ where: { role } });
    const seen = new Set(existing.map((person) => person.name.trim().toLowerCase()));
    const errors: string[] = [];
    let created = 0;
    for (let index = 1; index < rows.length; index += 1) {
      const row = rows[index];
      const cell = (column: string) => {
        const position = header.indexOf(column);
        return position < 0 ? '' : (row[position] ?? '').trim();
      };
      try {
        const name = requiredText(cell('name'), 'Name');
        const key = name.toLowerCase();
        if (seen.has(key)) throw new BadRequestException(`"${name}" already exists`);
        await this.people.save({
          id: randomUUID(),
          role,
          name,
          phone: optionalText(cell('phone')),
          email: optionalText(cell('email')),
          warehouseId: null,
          warehouseIds: [],
          allWarehouses: false,
          permissionGroupId: null,
        });
        seen.add(key);
        created += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Invalid row';
        errors.push(`Row ${index + 1}: ${message}`);
      }
    }
    return { created, errors };
  }

  /** The payment can cover several documents, so either all of them are paid or none is. */
  payDue(id: string, body: PayDueDto) {
    return inOneTransaction(this.people.manager.dataSource, async (runner) => {
      await holdLock(runner.manager, `due:${id}`);
      return this.payDueNow(id, body);
    });
  }

  private async payDueNow(id: string, body: PayDueDto) {
    const person = await this.people.findOne({ where: { id } });
    if (!person) throw new NotFoundException('Person not found');
    if (person.role !== 'supplier' && person.role !== 'customer') {
      throw new BadRequestException('Only a supplier or customer has a payment due');
    }
    const banks = await this.banks.find();
    this.parsePaymentMethod(body, banks);
    const open = person.role === 'supplier' ? await this.purchases.openDues(id) : await this.sales.openDues(id);
    if (!open.length) throw new BadRequestException('There is no payment due');
    const totalDue = round2(open.reduce((sum, document) => sum + document.due, 0));
    const requested = body.amount === undefined || body.amount === null ? totalDue : round2(Number(body.amount));
    if (!Number.isFinite(requested) || requested <= 0 || requested - totalDue > 0.001) {
      throw new BadRequestException('Payment must be more than zero and no more than the amount due');
    }
    const kind = person.role === 'supplier' ? this.purchases : this.sales;
    let left = requested;
    let paid = 0;
    let documents = 0;
    for (const document of open) {
      if (left <= 0.001) break;
      const slice = round2(Math.min(left, document.due));
      await kind.addPayment(document.id, {
        amount: slice,
        paymentMethod: body.paymentMethod,
        bankId: body.bankId,
        payslipUrl: body.payslipUrl,
      });
      left = round2(left - slice);
      paid = round2(paid + slice);
      documents += 1;
    }
    const updated = await this.presentOne(person);
    return { paid, remaining: updated.due, documents, person: updated };
  }

  payReturnDue(id: string, body: PayDueDto) {
    return inOneTransaction(this.people.manager.dataSource, async (runner) => {
      await holdLock(runner.manager, `due:${id}`);
      return this.payReturnDueNow(id, body);
    });
  }

  private async payReturnDueNow(id: string, body: PayDueDto) {
    const person = await this.people.findOne({ where: { id } });
    if (!person) throw new NotFoundException('Person not found');
    if (person.role !== 'supplier' && person.role !== 'customer') {
      throw new BadRequestException('Only a supplier or customer has a return due');
    }
    const banks = await this.banks.find();
    this.parsePaymentMethod(body, banks);
    const kind = person.role === 'supplier' ? 'purchase' : 'sale';
    const open = await this.returns.openDues(kind, id);
    if (!open.length) throw new BadRequestException('There is no return due');
    const totalDue = round2(open.reduce((sum, document) => sum + document.due, 0));
    const requested = body.amount === undefined || body.amount === null ? totalDue : round2(Number(body.amount));
    if (!Number.isFinite(requested) || requested <= 0 || requested - totalDue > 0.001) {
      throw new BadRequestException('Payment must be more than zero and no more than the return due');
    }
    let left = requested;
    let paid = 0;
    let documents = 0;
    for (const document of open) {
      if (left <= 0.001) break;
      const slice = round2(Math.min(left, document.due));
      await this.returns.addPayment(kind, document.id, {
        amount: slice,
        paymentMethod: body.paymentMethod,
        bankId: body.bankId,
        payslipUrl: body.payslipUrl,
      });
      left = round2(left - slice);
      paid = round2(paid + slice);
      documents += 1;
    }
    const updated = await this.presentOne(person);
    return { paid, remaining: updated.returnDue, documents, person: updated };
  }

  private parse(body: CreatePersonDto | UpdatePersonDto, warehouses: Warehouse[]) {
    const role = body.role;
    if (role !== 'supplier' && role !== 'customer' && role !== 'user') {
      throw new BadRequestException('Choose a person type');
    }
    const allWarehouses = role === 'user' && Boolean(body.allWarehouses);
    const requested = Array.isArray(body.warehouseIds) ? body.warehouseIds.filter((id): id is string => Boolean(id)) : [];
    if (role === 'user' && !allWarehouses && body.warehouseId && !requested.length) requested.push(body.warehouseId);
    const warehouseIds = [...new Set(requested)];
    if (role === 'user' && !allWarehouses && warehouseIds.length) {
      if (warehouseIds.some((id) => !warehouses.some((warehouse) => warehouse.id === id))) {
        throw new BadRequestException('Choose a warehouse for this user');
      }
    }
    const email = optionalText(body.email);
    return {
      role: role as PersonRole,
      name: requiredText(body.name, 'Name'),
      phone: optionalText(body.phone),
      email,
      telegramUsername: role === 'user' ? normalizeTelegramUsername(body.telegramUsername) : null,
      allWarehouses,
      warehouseIds: allWarehouses ? [] : warehouseIds,
      warehouseId: allWarehouses ? null : (warehouseIds[0] ?? null),
      permissionGroupId: role === 'user' ? optionalText(body.permissionGroupId) : null,
    };
  }

  /**
   * Staff records carry a login, a role and warehouses, so they need the user-role permission as
   * well. Nobody can manage someone with more access than they have, or hand out more than that.
   */
  private async assertMayManageStaff(action: 'create' | 'edit' | 'delete', current: Person | null, next: StaffAssignment | null) {
    if (next?.permissionGroupId && !(await this.groups.permissionsOf(next.permissionGroupId))) {
      throw new BadRequestException('Choose a role');
    }
    const access = limitedAccess();
    if (!access) return;
    assertCan('user-role', action);
    for (const staff of [current, next]) {
      if (!staff) continue;
      const permissions =
        (staff.permissionGroupId ? await this.groups.permissionsOf(staff.permissionGroupId) : null) ?? permissionsForGroup(null, null);
      const warehouseIds = staff.warehouseIds?.length ? staff.warehouseIds : staff.warehouseId ? [staff.warehouseId] : [];
      const withinWarehouses =
        access.allWarehouses || (!staff.allWarehouses && warehouseIds.every((id) => access.warehouseIds.includes(id)));
      if (!coversPermissions(access.permissions, permissions) || !withinWarehouses) {
        throw denied('You can only manage users who have no more access than you.');
      }
    }
  }

  private parsePaymentMethod(body: PayDueDto, banks: Bank[]) {
    const method = body.paymentMethod;
    if (method !== 'cash' && method !== 'bank') throw new BadRequestException('Choose a payment method');
    if (method === 'bank' && !banks.some((bank) => bank.id === body.bankId)) {
      throw new BadRequestException('Choose a bank');
    }
  }

  private async presentOne(person: Person) {
    const [view] = await this.presentMany([person], [person.id]);
    return view;
  }

  private async presentMany(people: Person[], ids?: string[]) {
    const has = (role: PersonRole) => people.some((person) => person.role === role);
    const none = Promise.resolve(new Map<string, number>());
    const [warehouses, purchaseDues, saleDues, purchaseReturnDues, saleReturnDues] = await Promise.all([
      this.warehouses.find(),
      has('supplier') ? this.purchases.dues(ids) : none,
      has('customer') ? this.sales.dues(ids) : none,
      has('supplier') ? this.returns.dues('purchase', ids) : none,
      has('customer') ? this.returns.dues('sale', ids) : none,
    ]);
    return people.map((person) => {
      const supplier = person.role === 'supplier';
      const customer = person.role === 'customer';
      const due = supplier ? purchaseDues.get(person.id) : customer ? saleDues.get(person.id) : 0;
      const returnDue = supplier ? purchaseReturnDues.get(person.id) : customer ? saleReturnDues.get(person.id) : 0;
      return this.present(person, warehouses, due ?? 0, returnDue ?? 0);
    });
  }

  private present(person: Person, warehouses: Warehouse[], due: number, returnDue: number) {
    return {
      id: person.id,
      role: person.role,
      name: person.name,
      phone: person.phone,
      email: person.email,
      telegramUsername: person.telegramUsername ?? null,
      allWarehouses: Boolean(person.allWarehouses),
      warehouseIds: assignedIds(person, warehouses),
      warehouseId: assignedIds(person, warehouses)[0] ?? null,
      warehouseName: person.allWarehouses
        ? 'All warehouses'
        : assignedIds(person, warehouses)
            .map((id) => warehouses.find((warehouse) => warehouse.id === id)?.name)
            .filter((name): name is string => Boolean(name))
            .join(', ') || null,
      due,
      returnDue,
      permissionGroupId: person.permissionGroupId ?? null,
      owner: Boolean(person.owner),
      active: !person.disabledAt,
    };
  }

  private ownerEmail() {
    return (process.env.ADMIN_EMAIL ?? 'admin@zemenstock.local').trim().toLowerCase();
  }

  private async ensureOwner() {
    const email = this.ownerEmail();
    const tenant = await this.people.manager.findOne(Tenant, {
      where: { slug: defaultTenantSlug() },
    });
    const tenantId = tenant?.id ?? DEFAULT_TENANT_ID;
    // This runs at start-up, outside any request, so the query sees every stock. ADMIN_EMAIL owns the
    // default stock only. Rows without a stock are older data that prepareTenants gives to it.
    const people = await this.people.find({
      where: [{ tenantId }, { tenantId: IsNull() }],
    });
    let owner = people.find((person) => (person.email ?? '').trim().toLowerCase() === email);
    const created = !owner;
    if (!owner) {
      owner = this.people.create({
        id: (await this.people.exists({ where: { id: 'usr-admin' } })) ? randomUUID() : 'usr-admin',
        tenantId: tenant?.id ?? null,
        role: 'user',
        name: 'Owner',
        phone: null,
        email,
        warehouseId: null,
        warehouseIds: [],
        allWarehouses: true,
        permissionGroupId: ownerGroupId,
        owner: true,
      });
    }
    const entitled =
      owner.owner &&
      owner.role === 'user' &&
      owner.allWarehouses &&
      owner.permissionGroupId === ownerGroupId &&
      (owner.email ?? '').trim().toLowerCase() === email;
    if (created || !entitled) {
      owner.owner = true;
      owner.role = 'user';
      owner.allWarehouses = true;
      owner.warehouseIds = [];
      owner.warehouseId = null;
      owner.permissionGroupId = ownerGroupId;
      owner.email = email;
      await this.people.save(owner);
    }
    for (const person of people) {
      if (person.id !== owner.id && person.owner) {
        person.owner = false;
        await this.people.save(person);
      }
    }
  }
}

/** The parts of a staff record that decide who can sign in and what they reach. */
function staffDetails(person: Person): Record<string, unknown> {
  return {
    name: person.name,
    email: person.email,
    role: person.permissionGroupId ?? null,
    allWarehouses: Boolean(person.allWarehouses),
    warehouseIds: person.warehouseIds ?? [],
  };
}

function assignedIds(person: Person, warehouses: Warehouse[]) {
  if (person.allWarehouses) return warehouses.map((warehouse) => warehouse.id);
  if (person.warehouseIds?.length) return person.warehouseIds;
  return person.warehouseId ? [person.warehouseId] : [];
}

function normalizeTelegramUsername(value: string | null | undefined) {
  const raw = optionalText(value);
  if (!raw) return null;
  const username = raw.replace(/^@+/, '').trim();
  return username || null;
}

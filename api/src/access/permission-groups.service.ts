import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { requiredText } from '../common/text.js';
import { Person } from '../people/entities/person.entity.js';
import { currentTenantId } from '../tenancy/context.js';
import {
  ADMIN_GROUP_ID,
  CASHIER_GROUP_ID,
  blankPermissions,
  cashierPermissions,
  coversPermissions,
  normalizePermissions,
  permissionsForGroup,
  type PermissionMap,
} from './catalog.js';
import { limitedAccess } from './context.js';
import type { CreatePermissionGroupDto, UpdatePermissionGroupDto } from './dto/permission-group.dto.js';
import { PermissionGroup } from './permission-group.entity.js';
import { denied } from './policy.js';

export type PermissionGroupView = {
  id: string;
  name: string;
  description: string;
  permissions: PermissionMap;
  /** Admin and Cashier come with every stock and cannot be deleted. */
  builtIn: boolean;
  /** False while a built-in role still has its original permissions. */
  saved: boolean;
};

@Injectable()
export class PermissionGroupsService {
  constructor(
    @InjectRepository(PermissionGroup) private readonly groups: Repository<PermissionGroup>,
    @InjectRepository(Person) private readonly people: Repository<Person>,
  ) {}

  async findAll(): Promise<PermissionGroupView[]> {
    const rows = await this.groups.find({ where: { tenantId: this.tenant() }, order: { createdAt: 'ASC' } });
    const cashier = rows.find((row) => row.id === CASHIER_GROUP_ID);
    return [
      {
        id: ADMIN_GROUP_ID,
        name: 'Admin',
        description: 'Full access to every part of the stock system.',
        permissions: blankPermissions(true),
        builtIn: true,
        saved: false,
      },
      cashier
        ? this.present(cashier)
        : {
            id: CASHIER_GROUP_ID,
            name: 'Cashier',
            description: 'Sales, purchases, returns, and the people those documents use.',
            permissions: cashierPermissions(),
            builtIn: true,
            saved: false,
          },
      ...rows.filter((row) => row.id !== CASHIER_GROUP_ID && row.id !== ADMIN_GROUP_ID).map((row) => this.present(row)),
    ];
  }

  async create(body: CreatePermissionGroupDto) {
    const tenantId = this.tenant();
    const id = body.id ?? `role-${randomUUID()}`;
    if (await this.groups.exists({ where: { tenantId, id } })) throw new ConflictException('That role already exists');
    const permissions = normalizePermissions(body.permissions);
    this.assertHeld(permissions);
    const saved = await this.groups.save({
      tenantId,
      id,
      name: requiredText(body.name, 'Role name'),
      description: body.description?.trim() ?? '',
      permissions,
    });
    return this.present(saved);
  }

  async update(id: string, body: UpdatePermissionGroupDto) {
    if (id === ADMIN_GROUP_ID) throw new BadRequestException('The Admin role cannot be changed');
    const tenantId = this.tenant();
    const current = await this.groups.findOne({ where: { tenantId, id } });
    if (!current && id !== CASHIER_GROUP_ID) throw new NotFoundException('Role not found');
    const permissions = normalizePermissions(body.permissions);
    this.assertHeld(permissionsForGroup(id, current?.permissions));
    this.assertHeld(permissions);
    const saved = await this.groups.save({
      ...current,
      tenantId,
      id,
      name: requiredText(body.name, 'Role name'),
      description: body.description?.trim() ?? '',
      permissions,
    });
    return this.present(saved);
  }

  async remove(id: string) {
    if (id === ADMIN_GROUP_ID || id === CASHIER_GROUP_ID) throw new BadRequestException('This role comes with the stock and cannot be deleted');
    const tenantId = this.tenant();
    const current = await this.groups.findOne({ where: { tenantId, id } });
    if (!current) throw new NotFoundException('Role not found');
    this.assertHeld(current.permissions);
    const users = await this.people.count({ where: { permissionGroupId: id } });
    if (users) throw new BadRequestException(`${users} ${users === 1 ? 'user has' : 'users have'} this role. Give them another role first`);
    await this.groups.delete({ tenantId, id });
    return { deleted: true };
  }

  /** The permissions a role gives, or null when the stock has no such role. */
  async permissionsOf(id: string) {
    if (id === ADMIN_GROUP_ID) return blankPermissions(true);
    const row = await this.groups.findOne({ where: { tenantId: this.tenant(), id } });
    if (!row && id !== CASHIER_GROUP_ID) return null;
    return permissionsForGroup(id, row?.permissions);
  }

  /** Nobody can hand out, or take over, more than their own role has. */
  private assertHeld(permissions: PermissionMap) {
    const access = limitedAccess();
    if (access && !coversPermissions(access.permissions, permissions)) {
      throw denied('You can only manage roles that have no more access than yours.');
    }
  }

  private present(row: PermissionGroup): PermissionGroupView {
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      permissions: normalizePermissions(row.permissions),
      builtIn: row.id === CASHIER_GROUP_ID,
      saved: true,
    };
  }

  private tenant() {
    const tenantId = currentTenantId();
    if (!tenantId) throw new BadRequestException('Open this stock from its address.');
    return tenantId;
  }
}

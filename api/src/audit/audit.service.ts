import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { type EntityManager, Repository } from 'typeorm';
import { currentAccess } from '../access/context.js';
import { madeBetween } from '../common/dates.js';
import { iso } from '../common/money.js';
import { pageResult, resolvePagination } from '../common/pagination.js';
import { Person } from '../people/entities/person.entity.js';
import { AuditLog } from './audit-log.entity.js';
import type { AuditQueryDto } from './audit-query.dto.js';

export type AuditEntry = {
  action: 'user.created' | 'user.updated' | 'user.deleted' | 'user.disabled' | 'user.enabled';
  entityType: 'user';
  entityId: string;
  entityName: string;
  details?: Record<string, unknown>;
};

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly logs: Repository<AuditLog>,
  ) {}

  /** Saved in the caller's transaction, so an action without its log entry cannot happen. */
  async record(manager: EntityManager, entry: AuditEntry) {
    const access = currentAccess();
    const actorId = access?.personId ?? access?.userId ?? null;
    const actor = access?.personId ? await manager.findOne(Person, { where: { id: access.personId } }) : null;
    await manager.save(AuditLog, {
      id: randomUUID(),
      actorId,
      actorName: actor?.name ?? null,
      ...entry,
      details: entry.details ?? null,
      createdAt: new Date(),
    });
  }

  async findAll(query: AuditQueryDto) {
    const { page, limit, skip } = resolvePagination(query);
    const made = madeBetween(query.from, query.to);
    const [rows, total] = await this.logs.findAndCount({
      where: {
        ...(made ? { createdAt: made } : {}),
        ...(query.entityId?.trim() ? { entityId: query.entityId.trim() } : {}),
      },
      order: { createdAt: 'DESC', id: 'ASC' },
      skip,
      take: limit,
    });
    return pageResult(
      rows.map((row) => ({
        id: row.id,
        actorId: row.actorId,
        actorName: row.actorName,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        entityName: row.entityName,
        details: row.details,
        createdAt: iso(row.createdAt),
      })),
      total,
      page,
      limit,
    );
  }
}

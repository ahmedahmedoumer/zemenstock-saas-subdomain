import { randomUUID } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import { Bank } from '../banks/entities/bank.entity.js';

export async function cashBank(manager: EntityManager) {
  const rows = await manager.find(Bank, { where: { kind: 'cash' }, order: { createdAt: 'ASC' } });
  if (rows[0]) return rows[0];
  return manager.save(Bank, {
    id: randomUUID(),
    name: 'Cash',
    accountNumber: null,
    openingBalance: 0,
    kind: 'cash',
  });
}

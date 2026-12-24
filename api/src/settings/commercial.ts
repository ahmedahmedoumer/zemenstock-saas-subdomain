import type { EntityManager } from 'typeorm';
import { CompanySetting } from './company-setting.entity.js';

export async function chargesEnabled(manager: EntityManager) {
  const [row] = await manager.getRepository(CompanySetting).find({ take: 1 });
  return row?.taxDiscountEnabled !== false;
}

export async function saleAllowsNegative(manager: EntityManager) {
  const [row] = await manager.getRepository(CompanySetting).find({ take: 1 });
  return row?.allowNegativeSale === true;
}

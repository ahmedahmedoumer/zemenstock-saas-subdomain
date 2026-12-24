import { BadRequestException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { Bank } from '../banks/entities/bank.entity.js';
import { Transaction } from '../transactions/entities/transaction.entity.js';
import { round2 } from './money.js';

export async function bankBalance(manager: EntityManager, bankId: string) {
  const bank = await manager.findOne(Bank, { where: { id: bankId } });
  if (!bank) throw new BadRequestException('Choose a bank');
  const row = await manager
    .createQueryBuilder(Transaction, 'row')
    .select(`COALESCE(SUM(CASE WHEN row.direction = 'in' THEN row.amount ELSE -row.amount END), 0)`, 'movement')
    .where('row.bankId = :bankId', { bankId })
    .getRawOne<{ movement: string }>();
  return {
    bank,
    balance: round2(Number(bank.openingBalance) + Number(row?.movement ?? 0)),
  };
}

export async function assertBankCovers(manager: EntityManager, bankId: string, amount: number) {
  const { bank, balance } = await bankBalance(manager, bankId);
  if (balance + 0.001 < amount) {
    throw new BadRequestException(`${bank.name} balance is ${balance.toFixed(2)}. This payment needs ${amount.toFixed(2)}.`);
  }
}

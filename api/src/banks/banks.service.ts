import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { round2 } from '../common/money.js';
import { optionalText, requiredText } from '../common/text.js';
import { Transaction } from '../transactions/entities/transaction.entity.js';
import { CreateBankDto } from './dto/create-bank.dto.js';
import { Bank } from './entities/bank.entity.js';

@Injectable()
export class BanksService {
  constructor(
    @InjectRepository(Bank)
    private readonly banks: Repository<Bank>,
    @InjectRepository(Transaction)
    private readonly transactions: Repository<Transaction>,
  ) {}

  async findAll() {
    const [rows, transactions] = await Promise.all([
      this.banks.find({ order: { createdAt: 'ASC' } }),
      this.transactions.find(),
    ]);
    return rows
      .map((bank) => this.present(bank, transactions))
      .sort((left, right) => Number(left.kind !== 'cash') - Number(right.kind !== 'cash') || left.name.localeCompare(right.name));
  }

  async create(body: CreateBankDto) {
    const bank = await this.banks.save({
      id: randomUUID(),
      name: requiredText(body.name, 'Bank name'),
      accountNumber: optionalText(body.accountNumber),
      openingBalance: openingBalance(body.openingBalance),
      kind: 'bank',
    });
    return this.present(bank, []);
  }

  async remove(id: string) {
    const bank = await this.banks.findOne({ where: { id } });
    if (!bank) throw new NotFoundException('Bank not found');
    if (bank.kind === 'cash') throw new BadRequestException('The cash account stays on the list so cash payments have a home');
    const used = await this.transactions.exists({ where: { bankId: id } });
    if (used) throw new BadRequestException('This bank already has transactions');
    await this.banks.delete({ id });
    return { deleted: true };
  }

  private present(bank: Bank, transactions: Transaction[]) {
    const movement = transactions
      .filter((row) => row.bankId === bank.id)
      .reduce((sum, row) => sum + (row.direction === 'in' ? Number(row.amount) : -Number(row.amount)), 0);
    const opening = Number(bank.openingBalance);
    return {
      id: bank.id,
      name: bank.name,
      accountNumber: bank.accountNumber,
      kind: bank.kind === 'cash' ? 'cash' : 'bank',
      openingBalance: opening,
      balance: round2(opening + movement),
    };
  }
}

function openingBalance(value: unknown) {
  if (value === undefined || value === null || value === '') return 0;
  const number = Number(value);
  if (!Number.isFinite(number)) throw new BadRequestException('Opening balance must be a number');
  return round2(number);
}

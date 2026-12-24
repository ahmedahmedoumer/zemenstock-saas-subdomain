import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Bank } from '../banks/entities/bank.entity.js';
import { ListQueryDto } from '../common/dto/list-query.dto.js';
import { iso } from '../common/money.js';
import { savePayslip, type PayslipFile } from '../common/payslip.js';
import { Transaction } from './entities/transaction.entity.js';

@Injectable()
export class TransactionsService {
  constructor(
    @InjectRepository(Transaction)
    private readonly transactions: Repository<Transaction>,
    @InjectRepository(Bank)
    private readonly banks: Repository<Bank>,
  ) {}

  async findAll(query: ListQueryDto = {}) {
    const [rows, banks] = await Promise.all([
      this.transactions.find({ order: { createdAt: 'DESC' } }),
      this.banks.find(),
    ]);
    const bankId = query.bankId?.trim();
    const selected = bankId ? banks.find((bank) => bank.id === bankId) : undefined;
    return rows
      .filter((transaction) => {
        if (!bankId) return true;
        if (transaction.bankId === bankId) return true;
        return selected?.kind === 'cash' && transaction.method === 'cash' && !transaction.bankId;
      })
      .map((transaction) => {
        const bank =
          banks.find((item) => item.id === transaction.bankId) ??
          (transaction.method === 'cash' && !transaction.bankId ? banks.find((item) => item.kind === 'cash') : undefined);
        return {
          id: transaction.id,
          source: transaction.source,
          sourceId: transaction.sourceId,
          reference: transaction.reference,
          partyName: transaction.partyName,
          method: transaction.method,
          bankId: bank?.id ?? transaction.bankId,
          bankName: bank?.name ?? null,
          accountNumber: bank?.accountNumber ?? null,
          accountKind: bank?.kind ?? null,
          payslipUrl: transaction.payslipUrl,
          direction: transaction.direction,
          amount: Number(transaction.amount),
          warehouseId: transaction.warehouseId,
          createdById: transaction.createdById,
          createdAt: iso(transaction.createdAt),
        };
      });
  }

  uploadPayslip(file?: PayslipFile) {
    if (!file?.buffer?.length) throw new BadRequestException('Choose a payslip file');
    return { url: savePayslip(file) };
  }
}

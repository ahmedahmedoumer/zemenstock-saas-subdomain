import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type FindOptionsWhere, In, IsNull, Repository } from 'typeorm';
import { Bank } from '../banks/entities/bank.entity.js';
import { madeBetween } from '../common/dates.js';
import { ListQueryDto } from '../common/dto/list-query.dto.js';
import { asMap } from '../common/lookup.js';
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
    const banks = await this.banks.find();
    const bankId = query.bankId?.trim();
    const cash = banks.find((bank) => bank.kind === 'cash');
    const shared: FindOptionsWhere<Transaction> = {};
    const made = madeBetween(query.from, query.to);
    if (made) shared.createdAt = made;
    if (query.warehouseId?.trim()) shared.warehouseId = query.warehouseId.trim();
    const where: FindOptionsWhere<Transaction>[] = [bankId ? { ...shared, bankId } : shared];
    if (bankId && bankId === cash?.id) where.push({ ...shared, bankId: IsNull(), method: 'cash' });
    return this.present(await this.transactions.find({ where, order: { createdAt: 'DESC' } }), banks);
  }

  async findSome(ids: string[]) {
    const [rows, banks] = await Promise.all([this.transactions.find({ where: { id: In(ids) } }), this.banks.find()]);
    return this.present(rows, banks);
  }

  /** The payments of one sale, purchase, return or expense. */
  async ofDocument(source: Transaction['source'], sourceId: string) {
    const [rows, banks] = await Promise.all([
      this.transactions.find({ where: { source, sourceId }, order: { createdAt: 'ASC' } }),
      this.banks.find(),
    ]);
    return this.present(rows, banks);
  }

  private present(rows: Transaction[], banks: Bank[]) {
    const named = asMap(banks);
    const cash = banks.find((bank) => bank.kind === 'cash');
    return rows.map((transaction) => {
      const bank = named.get(transaction.bankId ?? '') ?? (transaction.method === 'cash' && !transaction.bankId ? cash : undefined);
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

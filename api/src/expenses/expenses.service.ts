import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { assertWarehouse } from '../access/policy.js';
import { Bank } from '../banks/entities/bank.entity.js';
import { eachDay, parseDay, dayRange } from '../common/dates.js';
import type { ExpenseSchedule, PaymentMethod } from '../common/enums.js';
import { asDay, iso, round2 } from '../common/money.js';
import { cashBank } from '../common/cash-account.js';
import { payslipUrl, removePayslip } from '../common/payslip.js';
import { missingAsNull } from '../common/missing.js';
import { takeReference } from '../common/reference.js';
import { currentActor } from '../common/actor.js';
import { optionalText } from '../common/text.js';
import { ExpenseCategory } from '../expense-categories/entities/expense-category.entity.js';
import { Transaction } from '../transactions/entities/transaction.entity.js';
import { Warehouse } from '../warehouses/entities/warehouse.entity.js';
import { recordTime } from '../common/clock.js';
import { ListQueryDto } from '../common/dto/list-query.dto.js';
import { CreateExpenseDto } from './dto/create-expense.dto.js';
import { Expense } from './entities/expense.entity.js';

@Injectable()
export class ExpensesService {
  constructor(
    @InjectRepository(Expense)
    private readonly expenses: Repository<Expense>,
    @InjectRepository(ExpenseCategory)
    private readonly categories: Repository<ExpenseCategory>,
    @InjectRepository(Warehouse)
    private readonly warehouses: Repository<Warehouse>,
    @InjectRepository(Bank)
    private readonly banks: Repository<Bank>,
    @InjectRepository(Transaction)
    private readonly transactions: Repository<Transaction>,
  ) {}

  async findAll(query: ListQueryDto = {}) {
    const [expenses, categories, warehouses, banks] = await Promise.all([
      this.expenses.find({ order: { createdAt: 'DESC' } }),
      this.categories.find(),
      this.warehouses.find(),
      this.banks.find(),
    ]);
    const categoryId = query.categoryId?.trim();
    const warehouseId = query.warehouseId?.trim();
    const paymentMethod = query.paymentMethod?.trim();
    const { from, to } = dayRange(query.from, query.to);
    return expenses
      .filter((expense) => {
        if (categoryId && expense.categoryId !== categoryId) return false;
        if (warehouseId && expense.warehouseId !== warehouseId) return false;
        if (paymentMethod && expense.paymentMethod !== paymentMethod) return false;
        if (from || to) {
          const start = asDay(expense.date) ?? asDay(expense.startDate) ?? asDay(expense.createdAt);
          const end = asDay(expense.date) ?? asDay(expense.endDate) ?? asDay(expense.createdAt);
          if (!start || !end) return false;
          if (from && end < from) return false;
          if (to && start > to) return false;
        }
        return true;
      })
      .map((expense) => this.present(expense, categories, warehouses, banks));
  }

  findSome(ids: string[]) {
    return Promise.all(ids.map((id) => this.findOne(id).catch(missingAsNull))).then((rows) => rows.filter((row) => row !== null));
  }

  async findOne(id: string) {
    const expense = await this.expenses.findOne({ where: { id } });
    if (!expense) throw new NotFoundException('Expense not found');
    const [categories, warehouses, banks] = await Promise.all([this.categories.find(), this.warehouses.find(), this.banks.find()]);
    return this.present(expense, categories, warehouses, banks);
  }

  async create(body: CreateExpenseDto) {
    const [categories, warehouses, banks] = await Promise.all([this.categories.find(), this.warehouses.find(), this.banks.find()]);
    const category = categories.find((item) => item.id === body.categoryId);
    if (!category) throw new BadRequestException('Choose a category');
    const warehouse = warehouses.find((item) => item.id === body.warehouseId);
    if (!warehouse) throw new BadRequestException('Choose a warehouse');
    assertWarehouse(warehouse.id);
    const amount = round2(Number(body.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('Amount must be greater than zero');
    }
    const method = body.paymentMethod;
    if (method !== 'cash' && method !== 'bank') throw new BadRequestException('Choose a payment method');
    let bankId: string | null = null;
    if (method === 'bank') {
      if (!banks.some((bank) => bank.id === body.bankId && bank.kind !== 'cash')) throw new BadRequestException('Choose a bank');
      bankId = body.bankId ?? null;
    } else {
      bankId = (await cashBank(this.banks.manager)).id;
    }
    const schedule = body.schedule;
    let date: string | null = null;
    let startDate: string | null = null;
    let endDate: string | null = null;
    let paymentDate = '';
    if (schedule === 'fixed') {
      date = parseDay(body.date, 'Date');
      paymentDate = date;
    } else if (schedule === 'range') {
      startDate = parseDay(body.startDate, 'Start date');
      endDate = parseDay(body.endDate, 'End date');
      if (startDate > endDate) throw new BadRequestException('Start date must be on or before the end date');
      if (eachDay(startDate, endDate).length > 366) {
        throw new BadRequestException('A date range cannot be longer than 366 days');
      }
      paymentDate = startDate;
    } else {
      throw new BadRequestException('Choose a fixed date or a date range');
    }
    const slip = method === 'bank' ? payslipUrl(body.payslipUrl) : null;
    const expense = await this.expenses.manager.transaction(async (manager) => {
      const expense = await manager.save(Expense, {
        id: randomUUID(),
        reference: await takeReference(manager, Expense, 'EX'),
        categoryId: category.id,
        warehouseId: warehouse.id,
        amount,
        paymentMethod: method,
        bankId,
        details: optionalText(body.details),
        schedule,
        date,
        startDate,
        endDate,
        createdAt: recordTime(),
        createdById: currentActor(),
      });
      await manager.save(Transaction, {
        id: randomUUID(),
        source: 'expense',
        sourceId: expense.id,
        reference: expense.reference,
        partyName: category.name,
        method,
        bankId,
        payslipUrl: slip,
        direction: 'out',
        amount,
        warehouseId: warehouse.id,
        createdById: currentActor(),
        createdAt: new Date(`${paymentDate}T12:00:00.000Z`),
      });
      return expense;
    });
    return this.present(expense, categories, warehouses, banks);
  }

  async remove(id: string) {
    const expense = await this.expenses.findOne({ where: { id } });
    if (!expense) throw new NotFoundException('Expense not found');
    const payments = await this.transactions.find({
      where: { source: 'expense', sourceId: id },
    });
    await this.expenses.manager.transaction(async (manager) => {
      await manager.delete(Transaction, { source: 'expense', sourceId: id });
      await manager.delete(Expense, { id });
    });
    payments.forEach((payment) => removePayslip(payment.payslipUrl));
    return { deleted: true };
  }

  private present(expense: Expense, categories: ExpenseCategory[], warehouses: Warehouse[], banks: Bank[]) {
    const date = asDay(expense.date);
    const startDate = asDay(expense.startDate);
    const endDate = asDay(expense.endDate);
    const schedule = expense.schedule as ExpenseSchedule;
    const days = schedule === 'fixed' ? 1 : eachDay(startDate ?? '', endDate ?? '').length;
    const dayCount = Math.max(days, 1);
    return {
      id: expense.id,
      reference: expense.reference,
      categoryId: expense.categoryId,
      categoryName: categories.find((category) => category.id === expense.categoryId)?.name ?? 'Unknown',
      warehouseId: expense.warehouseId,
      warehouseName: warehouses.find((warehouse) => warehouse.id === expense.warehouseId)?.name ?? 'Unknown',
      amount: Number(expense.amount),
      paymentMethod: expense.paymentMethod as PaymentMethod,
      bankId: expense.bankId,
      bankName: banks.find((bank) => bank.id === expense.bankId)?.name ?? null,
      details: expense.details,
      schedule,
      date,
      startDate,
      endDate,
      dayCount,
      dailyAmount: round2(Number(expense.amount) / dayCount),
      createdAt: iso(expense.createdAt),
      createdById: expense.createdById ?? null,
    };
  }
}

import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { requiredText } from '../common/text.js';
import { Expense } from '../expenses/entities/expense.entity.js';
import { CreateExpenseCategoryDto } from './dto/create-expense-category.dto.js';
import { ExpenseCategory } from './entities/expense-category.entity.js';

@Injectable()
export class ExpenseCategoriesService {
  constructor(
    @InjectRepository(ExpenseCategory)
    private readonly categories: Repository<ExpenseCategory>,
    @InjectRepository(Expense)
    private readonly expenses: Repository<Expense>,
  ) {}

  async findAll() {
    const rows = await this.categories.find({ order: { createdAt: 'ASC' } });
    return rows.map((category) => ({ id: category.id, name: category.name }));
  }

  async create(body: CreateExpenseCategoryDto) {
    const name = requiredText(body.name, 'Category');
    const existing = await this.categories
      .createQueryBuilder('category')
      .where('LOWER(category.name) = LOWER(:name)', { name })
      .getOne();
    if (existing) throw new BadRequestException('That category already exists');
    const category = await this.categories.save({ id: randomUUID(), name });
    return { id: category.id, name: category.name };
  }

  async remove(id: string) {
    const category = await this.categories.findOne({ where: { id } });
    if (!category) throw new NotFoundException('Category not found');
    const used = await this.expenses.exists({ where: { categoryId: id } });
    if (used) throw new BadRequestException('This category is used by an expense');
    await this.categories.delete({ id });
    return { deleted: true };
  }
}

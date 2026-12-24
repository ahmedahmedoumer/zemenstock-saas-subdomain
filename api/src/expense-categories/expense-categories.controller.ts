import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { CreateExpenseCategoryDto } from './dto/create-expense-category.dto.js';
import { ExpenseCategoriesService } from './expense-categories.service.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';
import { RequiresPermission } from '../access/access.decorators.js';

@RequiresModule('expenses', { readable: true })
@RequiresPermission('expenses', { readable: true })
@Controller('expense-categories')
export class ExpenseCategoriesController {
  constructor(private readonly categories: ExpenseCategoriesService) {}

  @Get()
  findAll() {
    return this.categories.findAll();
  }

  @Post()
  create(@Body() body: CreateExpenseCategoryDto) {
    return this.categories.create(body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.categories.remove(id);
  }
}

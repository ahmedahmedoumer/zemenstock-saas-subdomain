import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { ListQueryDto } from '../common/dto/list-query.dto.js';
import { CreateExpenseDto } from './dto/create-expense.dto.js';
import { ExpensesService } from './expenses.service.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';

@RequiresModule('expenses', { readable: true })
@Controller('expenses')
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Get()
  findAll(@Query() query: ListQueryDto) {
    return this.expenses.findAll(query);
  }

  @Post()
  create(@Body() body: CreateExpenseDto) {
    return this.expenses.create(body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.expenses.remove(id);
  }
}

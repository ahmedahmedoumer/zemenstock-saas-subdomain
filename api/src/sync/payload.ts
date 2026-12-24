import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateAdjustmentDto } from '../adjustments/dto/create-adjustment.dto.js';
import { CreateBankDto } from '../banks/dto/create-bank.dto.js';
import { CreateExpenseCategoryDto } from '../expense-categories/dto/create-expense-category.dto.js';
import { CreateExpenseDto } from '../expenses/dto/create-expense.dto.js';
import { CreatePersonDto } from '../people/dto/create-person.dto.js';
import { ProductFormDto } from '../products/dto/product-form.dto.js';
import { SaveReturnDto } from '../returns/dto/save-return.dto.js';
import { CreateTradeDto } from '../sales/dto/create-trade.dto.js';
import { PaymentDto } from '../sales/dto/payment.dto.js';
import { SaveSettingsDto } from '../settings/dto/save-settings.dto.js';
import { CreateTransferDto } from '../transfers/dto/create-transfer.dto.js';
import { CreateWarehouseDto } from '../warehouses/dto/create-warehouse.dto.js';

const SHAPES = {
  product: ProductFormDto,
  warehouse: CreateWarehouseDto,
  person: CreatePersonDto,
  sale: CreateTradeDto,
  purchase: CreateTradeDto,
  payment: PaymentDto,
  stock_adjustment: CreateAdjustmentDto,
  stock_transfer: CreateTransferDto,
  return: SaveReturnDto,
  bank: CreateBankDto,
  settings: SaveSettingsDto,
  expense: CreateExpenseDto,
  expense_category: CreateExpenseCategoryDto,
};

export type Shape = keyof typeof SHAPES;
type Instance<S extends Shape> = InstanceType<(typeof SHAPES)[S]>;

/** Gives a queued change the same check and clean-up its own route gives a request body. */
export async function shaped<S extends Shape>(shape: S, payload: Record<string, unknown>): Promise<Instance<S>> {
  const instance = plainToInstance(SHAPES[shape] as new () => object, payload);
  const errors = await validate(instance, { whitelist: true });
  if (errors.length) throw new BadRequestException('Some details on this change are not valid');
  return instance as Instance<S>;
}

import { Allow } from 'class-validator';

export class CreateExpenseDto {
  @Allow()
  categoryId?: string;

  @Allow()
  warehouseId?: string;

  @Allow()
  amount?: number;

  @Allow()
  paymentMethod?: string | null;

  @Allow()
  bankId?: string | null;

  @Allow()
  payslipUrl?: string | null;

  @Allow()
  details?: string | null;

  @Allow()
  schedule?: string;

  @Allow()
  date?: string | null;

  @Allow()
  startDate?: string | null;

  @Allow()
  endDate?: string | null;
}

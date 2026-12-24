import { Allow } from 'class-validator';

export class PayDueDto {
  @Allow()
  amount?: number;

  @Allow()
  paymentMethod?: string | null;

  @Allow()
  bankId?: string | null;

  @Allow()
  payslipUrl?: string | null;
}

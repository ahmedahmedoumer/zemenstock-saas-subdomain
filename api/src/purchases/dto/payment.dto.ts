import { Allow } from 'class-validator';

export class PaymentDto {
  @Allow()
  amount?: number;

  @Allow()
  paymentMethod?: string | null;

  @Allow()
  bankId?: string | null;

  @Allow()
  payslipUrl?: string | null;
}

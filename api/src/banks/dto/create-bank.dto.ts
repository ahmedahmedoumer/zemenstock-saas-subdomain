import { Allow } from 'class-validator';

export class CreateBankDto {
  @Allow()
  name?: string;

  @Allow()
  accountNumber?: string | null;

  @Allow()
  openingBalance?: number | string | null;
}

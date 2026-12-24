import { Allow } from 'class-validator';

export class UpdateQuotationStatusDto {
  @Allow()
  status?: string;
}

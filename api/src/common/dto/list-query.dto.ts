import { Allow } from 'class-validator';

export class ListQueryDto {
  @Allow()
  warehouseId?: string;

  @Allow()
  partyId?: string;

  @Allow()
  categoryId?: string;

  @Allow()
  from?: string;

  @Allow()
  to?: string;

  @Allow()
  status?: string;

  @Allow()
  paymentMethod?: string;

  @Allow()
  bankId?: string;
}

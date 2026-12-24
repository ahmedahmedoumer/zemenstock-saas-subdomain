import { Allow } from 'class-validator';
import { PaginationQueryDto } from '../pagination.js';

export class TradesQueryDto extends PaginationQueryDto {
  @Allow()
  reference?: string;

  @Allow()
  party?: string;

  @Allow()
  partyId?: string;

  @Allow()
  warehouse?: string;

  @Allow()
  warehouseId?: string;

  @Allow()
  status?: string;

  @Allow()
  fulfillmentStatus?: string;

  /** First and last day, as YYYY-MM-DD. */
  @Allow()
  from?: string;

  @Allow()
  to?: string;
}

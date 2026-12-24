import { Allow } from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination.js';

export class StockMovementsQueryDto extends PaginationQueryDto {
  @Allow()
  from?: string;

  @Allow()
  to?: string;

  @Allow()
  warehouseId?: string;

  @Allow()
  productId?: string;

  @Allow()
  kind?: string;
}

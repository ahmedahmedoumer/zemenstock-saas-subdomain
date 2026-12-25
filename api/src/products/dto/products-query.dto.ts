import { Allow } from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination.js';

export class ProductsQueryDto extends PaginationQueryDto {
  @Allow()
  warehouseId?: string;

  /** What the search box above a list holds: any part of a name, code, category or brand. */
  @Allow()
  search?: string;

  @Allow()
  code?: string;

  @Allow()
  product?: string;

  @Allow()
  productId?: string;

  @Allow()
  category?: string;

  @Allow()
  brand?: string;
}

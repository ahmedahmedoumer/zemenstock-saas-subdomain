import { Allow } from 'class-validator';
import { PaginationQueryDto } from '../common/pagination.js';

export class AuditQueryDto extends PaginationQueryDto {
  @Allow()
  from?: string;

  @Allow()
  to?: string;

  @Allow()
  entityId?: string;
}

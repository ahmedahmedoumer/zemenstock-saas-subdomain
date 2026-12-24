import { Allow } from 'class-validator';

export class DashboardQueryDto {
  @Allow()
  from?: string;

  @Allow()
  to?: string;

  @Allow()
  warehouseId?: string;

  @Allow()
  actorId?: string;

  @Allow()
  warehouseIds?: string;

  @Allow()
  includeProfit?: string;
}

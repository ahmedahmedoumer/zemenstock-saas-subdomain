import { Type } from 'class-transformer';
import { Allow, IsArray, IsOptional, ValidateNested } from 'class-validator';

export class AdjustmentLineDto {
  @Allow()
  productId?: string;

  @Allow()
  actualQty?: number;
}

export class CreateAdjustmentDto {
  @Allow()
  warehouseId?: string;

  @Allow()
  notes?: string | null;

  @Allow()
  date?: string | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AdjustmentLineDto)
  lines?: AdjustmentLineDto[];
}

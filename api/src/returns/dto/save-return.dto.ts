import { Type } from 'class-transformer';
import { Allow, IsArray, IsOptional, ValidateNested } from 'class-validator';

export class ReturnLineDto {
  @Allow()
  productId?: string;

  @Allow()
  qty?: number;
}

export class SaveReturnDto {
  @Allow()
  sourceId?: string;

  @Allow()
  notes?: string | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReturnLineDto)
  lines?: ReturnLineDto[];
}

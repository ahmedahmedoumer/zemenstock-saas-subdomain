import { Type } from 'class-transformer';
import { Allow, IsArray, IsOptional, ValidateNested } from 'class-validator';

export class QuotationLineDto {
  @Allow()
  productId?: string;

  @Allow()
  qty?: number;

  @Allow()
  unitPrice?: number;

  @Allow()
  discount?: number;
}

export class CreateQuotationDto {
  @Allow()
  partyId?: string;

  @Allow()
  warehouseId?: string;

  @Allow()
  discount?: number;

  @Allow()
  notes?: string | null;

  @Allow()
  validUntil?: string | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuotationLineDto)
  lines?: QuotationLineDto[];
}

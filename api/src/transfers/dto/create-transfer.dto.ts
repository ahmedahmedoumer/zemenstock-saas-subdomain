import { Type } from 'class-transformer';
import { Allow, IsArray, IsOptional, ValidateNested } from 'class-validator';

export class TransferLineDto {
  @Allow()
  productId?: string;

  @Allow()
  qty?: number;

  @Allow()
  unitCost?: number;

  @Allow()
  discount?: number;

  @Allow()
  tax?: number;
}

export class CreateTransferDto {
  @Allow()
  fromWarehouseId?: string;

  @Allow()
  toWarehouseId?: string;

  @Allow()
  receiverId?: string;

  @Allow()
  notes?: string | null;

  @Allow()
  discount?: number;

  @Allow()
  orderTax?: number;

  @Allow()
  shipping?: number;

  @Allow()
  date?: string | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TransferLineDto)
  lines?: TransferLineDto[];
}

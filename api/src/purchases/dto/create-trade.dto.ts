import { Type } from 'class-transformer';
import { Allow, IsArray, IsOptional, ValidateNested } from 'class-validator';

export class TradeLineDto {
  @Allow()
  productId?: string;

  @Allow()
  qty?: number;

  @Allow()
  unitPrice?: number;

  @Allow()
  discount?: number;

  @Allow()
  unit?: string;

  @Allow()
  tax?: number;

  @Allow()
  taxType?: string;
}

export class TradePaymentDto {
  @Allow()
  paymentMethod?: string | null;

  @Allow()
  amount?: number;

  @Allow()
  bankId?: string | null;

  @Allow()
  payslipUrl?: string | null;
}

export class CreateTradeDto {
  @Allow()
  partyId?: string;

  @Allow()
  warehouseId?: string;

  @Allow()
  discount?: number;

  @Allow()
  paymentStatus?: string;

  @Allow()
  paymentMethod?: string | null;

  @Allow()
  bankId?: string | null;

  @Allow()
  payslipUrl?: string | null;

  @Allow()
  paidAmount?: number;

  @Allow()
  fulfillmentStatus?: string;

  @Allow()
  notes?: string | null;

  @Allow()
  date?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TradePaymentDto)
  payments?: TradePaymentDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TradeLineDto)
  lines?: TradeLineDto[];
}

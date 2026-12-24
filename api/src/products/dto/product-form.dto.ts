import { Allow } from 'class-validator';

export class ProductFormDto {
  @Allow()
  name?: string;

  @Allow()
  genericName?: string;

  @Allow()
  code?: string;

  @Allow()
  cost?: string;

  @Allow()
  price?: string;

  @Allow()
  unit?: string;

  @Allow()
  purchaseUnit?: string;

  @Allow()
  salesUnit?: string;

  @Allow()
  discount?: string;

  @Allow()
  orderTax?: string;

  @Allow()
  taxType?: string;

  @Allow()
  initialQty?: string;

  @Allow()
  warehouseId?: string;

  @Allow()
  category?: string;

  @Allow()
  brand?: string;

  @Allow()
  note?: string;

  @Allow()
  stockAlert?: string;

  @Allow()
  openings?: string;

  @Allow()
  alerts?: string;

  @Allow()
  model?: string;

  @Allow()
  barcodeSymbology?: string;

  @Allow()
  featured?: string;

  @Allow()
  hasCommission?: string;

  @Allow()
  commissionType?: string;

  @Allow()
  commissionValue?: string;

  @Allow()
  removeImage?: string;

  @Allow()
  imageOrder?: string;
}

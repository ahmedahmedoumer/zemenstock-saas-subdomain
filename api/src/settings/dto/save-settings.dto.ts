import { Allow } from 'class-validator';

export class SaveSettingsDto {
  @Allow()
  company?: string;

  @Allow()
  phone?: string;

  @Allow()
  email?: string;

  @Allow()
  address?: string;

  @Allow()
  taxDiscountEnabled?: boolean;

  @Allow()
  allowNegativeSale?: boolean;

  @Allow()
  assistantEnabled?: boolean;

  @Allow()
  defaultCustomerId?: string | null;

  @Allow()
  defaultWarehouseId?: string | null;

  @Allow()
  language?: string;
}

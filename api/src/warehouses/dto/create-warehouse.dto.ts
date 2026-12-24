import { Allow } from 'class-validator';

export class CreateWarehouseDto {
  @Allow()
  name?: string;

  @Allow()
  phone?: string | null;

  @Allow()
  email?: string | null;

  @Allow()
  country?: string | null;

  @Allow()
  city?: string | null;

  @Allow()
  zipCode?: string | null;
}

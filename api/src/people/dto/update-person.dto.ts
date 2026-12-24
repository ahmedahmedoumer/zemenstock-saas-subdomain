import { Allow } from 'class-validator';

export class UpdatePersonDto {
  @Allow()
  role?: string;

  @Allow()
  name?: string;

  @Allow()
  phone?: string | null;

  @Allow()
  email?: string | null;

  @Allow()
  telegramUsername?: string | null;

  @Allow()
  password?: string | null;

  @Allow()
  warehouseId?: string | null;

  @Allow()
  warehouseIds?: string[];

  @Allow()
  allWarehouses?: boolean;

  @Allow()
  permissionGroupId?: string | null;
}

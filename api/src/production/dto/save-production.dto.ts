import { Allow } from 'class-validator';

export class SaveProductionDto {
  @Allow()
  recipeId?: string;

  @Allow()
  warehouseId?: string;

  @Allow()
  batches?: number;

  @Allow()
  outputWasteQty?: number;

  @Allow()
  notes?: string | null;

  @Allow()
  date?: string | null;
}

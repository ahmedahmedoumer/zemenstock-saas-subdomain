import { Type } from 'class-transformer';
import { Allow, IsArray, IsOptional, ValidateNested } from 'class-validator';

export class RecipeLineDto {
  @Allow()
  productId?: string;

  @Allow()
  qty?: number;

  @Allow()
  wastePercent?: number;
}

export class SaveRecipeDto {
  @Allow()
  name?: string;

  @Allow()
  productId?: string;

  @Allow()
  yieldQty?: number;

  @Allow()
  notes?: string | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RecipeLineDto)
  lines?: RecipeLineDto[];
}

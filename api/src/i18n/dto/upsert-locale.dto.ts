import { Allow, IsObject, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class UpsertLocaleDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(8)
  locale?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @Allow()
  @IsObject()
  strings!: Record<string, string>;
}

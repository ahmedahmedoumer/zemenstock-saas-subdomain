import { IsObject, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class CreatePermissionGroupDto {
  /** Lets a role that was saved in one browser keep the id its staff already point at. */
  @IsOptional()
  @Matches(/^role-[a-z0-9-]{1,60}$/)
  id?: string;

  @IsString()
  @MaxLength(80)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  description?: string;

  @IsObject()
  permissions: Record<string, unknown>;
}

export class UpdatePermissionGroupDto {
  @IsString()
  @MaxLength(80)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  description?: string;

  @IsObject()
  permissions: Record<string, unknown>;
}

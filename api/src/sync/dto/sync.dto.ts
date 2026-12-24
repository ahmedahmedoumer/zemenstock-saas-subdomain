import { Allow } from 'class-validator';

export class SyncOperationDto {
  @Allow()
  id?: string;

  @Allow()
  entityType?: string;

  @Allow()
  entityId?: string;

  @Allow()
  operationType?: string;

  @Allow()
  payload?: Record<string, unknown>;

  @Allow()
  idempotencyKey?: string;
}

export class SyncPushDto {
  @Allow()
  deviceId?: string;

  @Allow()
  operations?: SyncOperationDto[];
}

import { ArgumentMetadata, Injectable, ValidationPipe } from '@nestjs/common';

/** Checks request bodies. A request sent without one reads as empty, so handlers can say what is missing. */
@Injectable()
export class BodyPipe extends ValidationPipe {
  constructor() {
    super({ whitelist: true, transform: true });
  }

  override transform(value: unknown, metadata: ArgumentMetadata) {
    return super.transform(metadata.type === 'body' && !metadata.data ? (value ?? {}) : value, metadata) as Promise<unknown>;
  }
}

import { Allow } from 'class-validator';

export class ExportDto {
  @Allow()
  format?: string;

  @Allow()
  title?: string;

  @Allow()
  filename?: string;

  @Allow()
  headers?: string[];

  @Allow()
  rows?: string[][];
}

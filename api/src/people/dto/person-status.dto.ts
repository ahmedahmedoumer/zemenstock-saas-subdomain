import { Allow } from 'class-validator';

export class PersonStatusDto {
  @Allow()
  active?: boolean;
}

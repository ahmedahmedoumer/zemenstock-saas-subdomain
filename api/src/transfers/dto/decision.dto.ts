import { Allow } from 'class-validator';

export class DecisionDto {
  @Allow()
  userId?: string;
}

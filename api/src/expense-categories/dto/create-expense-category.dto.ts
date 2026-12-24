import { Allow } from 'class-validator';

export class CreateExpenseCategoryDto {
  @Allow()
  name?: string;
}

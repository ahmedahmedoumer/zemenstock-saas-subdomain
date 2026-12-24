import { Allow } from 'class-validator';

export class PeopleQueryDto {
  @Allow()
  role?: string;
}

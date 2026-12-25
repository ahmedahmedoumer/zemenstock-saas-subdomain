import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class AskDto {
  @IsString({ message: 'Write a question' })
  @IsNotEmpty({ message: 'Write a question' })
  @MaxLength(1000, { message: 'Write a shorter question' })
  question: string;

  /** The language to answer in. Left out, it is the one of the stock. */
  @IsOptional()
  @IsString({ message: 'Choose a language' })
  locale?: string;
}

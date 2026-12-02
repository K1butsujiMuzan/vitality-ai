import { IsOptional, IsString, MaxLength } from 'class-validator';

export class PublishTaskDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  context?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;
}

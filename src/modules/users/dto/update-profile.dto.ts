import { IsOptional, IsString, MaxLength, Matches, MinLength } from 'class-validator';

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  full_name?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\+\d{10,15}$/, { message: 'phone must be E.164 format (+5562999999999)' })
  phone?: string;
}

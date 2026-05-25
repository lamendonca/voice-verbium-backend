import { IsIn, IsNotEmpty, IsString } from 'class-validator';

export type PaymentMethod = 'pix' | 'credit_card' | 'boleto';

export class SubscribeDto {
  @IsString()
  @IsNotEmpty()
  plan_code!: string;

  @IsIn(['pix', 'credit_card', 'boleto'])
  payment_method!: PaymentMethod;
}

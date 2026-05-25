import { IsIn, IsNotEmpty, IsString } from 'class-validator';
import { PaymentMethod } from './subscribe.dto';

export class PurchaseCreditsDto {
  @IsString()
  @IsNotEmpty()
  package_code!: string;

  @IsIn(['pix', 'credit_card', 'boleto'])
  payment_method!: PaymentMethod;
}

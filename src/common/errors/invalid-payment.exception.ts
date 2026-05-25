import { HttpException, HttpStatus } from '@nestjs/common';

export class InvalidPaymentException extends HttpException {
  constructor(message = 'Dados de pagamento inválidos') {
    super(message, HttpStatus.UNPROCESSABLE_ENTITY);
  }
}

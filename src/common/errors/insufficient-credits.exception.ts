import { HttpException, HttpStatus } from '@nestjs/common';

export class InsufficientCreditsException extends HttpException {
  constructor(message = 'Créditos insuficientes para processar o áudio') {
    super(message, HttpStatus.PAYMENT_REQUIRED);
  }
}

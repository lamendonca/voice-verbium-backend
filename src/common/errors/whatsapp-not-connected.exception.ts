import { HttpException, HttpStatus } from '@nestjs/common';

export class WhatsappNotConnectedException extends HttpException {
  constructor(message = 'Instância WhatsApp não conectada') {
    super(message, HttpStatus.SERVICE_UNAVAILABLE);
  }
}

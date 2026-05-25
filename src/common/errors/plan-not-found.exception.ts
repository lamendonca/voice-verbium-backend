import { HttpException, HttpStatus } from '@nestjs/common';

export class PlanNotFoundException extends HttpException {
  constructor(message = 'Plano não encontrado') {
    super(message, HttpStatus.NOT_FOUND);
  }
}

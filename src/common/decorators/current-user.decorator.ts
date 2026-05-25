import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Request } from 'express';

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): { id: string; email: string } => {
    const request = ctx
      .switchToHttp()
      .getRequest<Request & { user: { id: string; email: string } }>();
    return request.user;
  },
);

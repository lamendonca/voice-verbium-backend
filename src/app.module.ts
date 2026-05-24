import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { HealthController } from './modules/health/health.controller';

const isProduction = process.env.NODE_ENV === 'production';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
    }),
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.LOG_LEVEL ?? (isProduction ? 'info' : 'debug'),
        transport: isProduction
          ? undefined
          : {
              target: 'pino-pretty',
              options: { singleLine: true, colorize: true },
            },
        redact: {
          paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            'req.headers["x-evolution-secret"]',
            'req.headers["asaas-access-token"]',
            '*.password',
            '*.secret',
            '*.token',
            '*.apiKey',
          ],
          censor: '[redacted]',
        },
        customProps: () => ({ service: 'voice-verbium-api' }),
      },
    }),
  ],
  controllers: [HealthController],
})
export class AppModule {}

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { HealthController } from './modules/health/health.controller';
import { validate } from './config/env.validation';
import { SharedModule } from './shared/shared.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { WhatsappModule } from './modules/whatsapp/whatsapp.module';
import { WebhooksModule } from './modules/webhooks/webhooks.module';
import { TranscriptionModule } from './modules/transcription/transcription.module';
import { WorkersModule } from './workers/workers.module';
import { PlansModule } from './modules/plans/plans.module';
import { BillingModule } from './modules/billing/billing.module';
import { PausedChatsModule } from './modules/paused-chats/paused-chats.module';
import { TranscriptionHistoryModule } from './modules/transcription-history/transcription-history.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';

const isProduction = process.env.NODE_ENV === 'production';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate,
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
    SharedModule,
    AuthModule,
    UsersModule,
    WhatsappModule,
    WebhooksModule,
    TranscriptionModule,
    WorkersModule,
    PlansModule,
    BillingModule,
    PausedChatsModule,
    TranscriptionHistoryModule,
    DashboardModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}

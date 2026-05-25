import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { WhatsappModule } from '../modules/whatsapp/whatsapp.module';
import { TranscriptionModule } from '../modules/transcription/transcription.module';
import { CommandHandlerService } from '../modules/transcription/command-handler.service';
import { TranscriptionWorker } from './transcription.worker';
import { LowCreditNotificationWorker } from './low-credit-notification.worker';
import { CreditExpirationWorker } from './credit-expiration.worker';

@Module({
  imports: [ScheduleModule.forRoot(), WhatsappModule, TranscriptionModule],
  providers: [
    TranscriptionWorker,
    LowCreditNotificationWorker,
    CommandHandlerService,
    CreditExpirationWorker,
  ],
})
export class WorkersModule {}

import { Module } from '@nestjs/common';
import { EvolutionClient } from './evolution.client';
import { WhatsappService } from './whatsapp.service';
import { WhatsappController } from './whatsapp.controller';
import { WelcomeMessageWorker } from './welcome-message.worker';

@Module({
  controllers: [WhatsappController],
  providers: [EvolutionClient, WhatsappService, WelcomeMessageWorker],
  exports: [WhatsappService, EvolutionClient],
})
export class WhatsappModule {}

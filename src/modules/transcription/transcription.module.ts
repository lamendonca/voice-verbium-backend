import { Module } from '@nestjs/common';
import { GroqClient } from './groq.client';
import { OpenAiClient } from './openai.client';
import { TranscriptionService } from './transcription.service';

@Module({
  providers: [GroqClient, OpenAiClient, TranscriptionService],
  exports: [TranscriptionService],
})
export class TranscriptionModule {}

import { Module } from '@nestjs/common';
import { TranscriptionHistoryController } from './transcription-history.controller';
import { TranscriptionHistoryService } from './transcription-history.service';

@Module({
  controllers: [TranscriptionHistoryController],
  providers: [TranscriptionHistoryService],
  exports: [TranscriptionHistoryService],
})
export class TranscriptionHistoryModule {}

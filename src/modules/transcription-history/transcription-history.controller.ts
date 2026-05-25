import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { JwtGuard } from '../auth/jwt.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { TranscriptionHistoryService, TranscriptionPage } from './transcription-history.service';

@Controller('transcriptions')
@UseGuards(JwtGuard)
export class TranscriptionHistoryController {
  constructor(private readonly transcriptionHistoryService: TranscriptionHistoryService) {}

  @Get()
  async listTranscriptions(
    @CurrentUser() user: { id: string },
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<TranscriptionPage> {
    const parsedLimit = limit ? parseInt(limit, 10) : undefined;
    return this.transcriptionHistoryService.listTranscriptions(user.id, parsedLimit, cursor);
  }
}

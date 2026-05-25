import { Module } from '@nestjs/common';
import { PausedChatsController } from './paused-chats.controller';
import { PausedChatsService } from './paused-chats.service';

@Module({
  controllers: [PausedChatsController],
  providers: [PausedChatsService],
  exports: [PausedChatsService],
})
export class PausedChatsModule {}

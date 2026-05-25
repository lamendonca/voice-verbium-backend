import { Controller, Delete, Get, HttpCode, Param, UseGuards } from '@nestjs/common';
import { JwtGuard } from '../auth/jwt.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PausedChat, PausedChatsService } from './paused-chats.service';

@Controller('paused-chats')
@UseGuards(JwtGuard)
export class PausedChatsController {
  constructor(private readonly pausedChatsService: PausedChatsService) {}

  @Get()
  async listPausedChats(@CurrentUser() user: { id: string }): Promise<{ chats: PausedChat[] }> {
    const chats = await this.pausedChatsService.listPausedChats(user.id);
    return { chats };
  }

  @Delete(':id')
  @HttpCode(200)
  async reactivateChat(
    @CurrentUser() user: { id: string },
    @Param('id') chatId: string,
  ): Promise<{ reactivated: boolean }> {
    await this.pausedChatsService.reactivateChat(user.id, chatId);
    return { reactivated: true };
  }
}

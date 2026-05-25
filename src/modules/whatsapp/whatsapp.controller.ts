import { Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { JwtGuard } from '../auth/jwt.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { WhatsappService } from './whatsapp.service';

@Controller('whatsapp')
export class WhatsappController {
  constructor(private readonly whatsappService: WhatsappService) {}

  @Get()
  @UseGuards(JwtGuard)
  getStatus(
    @CurrentUser() user: { id: string; email: string },
  ): Promise<{ status: string; phone_number: string | null; last_connected_at: string | null }> {
    return this.whatsappService.getStatus(user.id);
  }

  @Post('connect')
  @UseGuards(JwtGuard)
  connect(
    @CurrentUser() user: { id: string; email: string },
  ): Promise<{ status: string; qr_code_base64: string; expires_at: string }> {
    return this.whatsappService.connect(user.id);
  }

  @Post('disconnect')
  @UseGuards(JwtGuard)
  @HttpCode(HttpStatus.OK)
  async disconnect(
    @CurrentUser() user: { id: string; email: string },
  ): Promise<{ status: string }> {
    await this.whatsappService.disconnect(user.id);
    return { status: 'disconnected' };
  }
}

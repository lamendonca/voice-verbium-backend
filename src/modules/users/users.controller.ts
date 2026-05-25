import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { JwtGuard } from '../auth/jwt.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UsersService } from './users.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { ProfileDto } from './dto/profile.dto';

@Controller('me')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @UseGuards(JwtGuard)
  getProfile(@CurrentUser() user: { id: string; email: string }): Promise<ProfileDto> {
    return this.usersService.getProfile(user.id, user.email);
  }

  @Patch()
  @UseGuards(JwtGuard)
  updateProfile(
    @CurrentUser() user: { id: string; email: string },
    @Body() dto: UpdateProfileDto,
  ): Promise<ProfileDto> {
    return this.usersService.updateProfile(user.id, dto);
  }

  @Delete()
  @UseGuards(JwtGuard)
  @HttpCode(HttpStatus.OK)
  async deleteAccount(
    @CurrentUser() user: { id: string; email: string },
  ): Promise<{ deleted: boolean }> {
    await this.usersService.deleteAccount(user.id);
    return { deleted: true };
  }
}

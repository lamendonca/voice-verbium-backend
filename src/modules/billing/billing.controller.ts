import { Body, Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { JwtGuard } from '../auth/jwt.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { BillingService } from './billing.service';
import { SubscribeDto } from './dto/subscribe.dto';
import { PurchaseCreditsDto } from './dto/purchase-credits.dto';
import {
  BillingStatusDto,
  PurchaseCreditsResponseDto,
  SubscribeResponseDto,
} from './dto/billing-status.dto';

@Controller('billing')
@UseGuards(JwtGuard)
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @Get('status')
  getStatus(@CurrentUser() user: { id: string; email: string }): Promise<BillingStatusDto> {
    return this.billingService.getBillingStatus(user.id);
  }

  @Post('subscribe')
  @HttpCode(HttpStatus.CREATED)
  subscribe(
    @CurrentUser() user: { id: string; email: string },
    @Body() dto: SubscribeDto,
  ): Promise<SubscribeResponseDto> {
    return this.billingService.subscribe(user.id, dto.plan_code, dto.payment_method);
  }

  @Post('cancel')
  @HttpCode(HttpStatus.OK)
  cancel(
    @CurrentUser() user: { id: string; email: string },
  ): Promise<{ canceled: boolean; access_until: string }> {
    return this.billingService.cancelSubscription(user.id);
  }

  @Post('extra-credits/purchase')
  @HttpCode(HttpStatus.CREATED)
  purchaseExtraCredits(
    @CurrentUser() user: { id: string; email: string },
    @Body() dto: PurchaseCreditsDto,
  ): Promise<PurchaseCreditsResponseDto> {
    return this.billingService.purchaseExtraCredits(user.id, dto.package_code, dto.payment_method);
  }
}
